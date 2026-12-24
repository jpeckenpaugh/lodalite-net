// Love Letter renderer — full-stage 4-seat table (You South, AI West/North/East).
//
// Rebuilt completely from state/legalMoves/selectedFrom on every render; fresh
// listeners each time; no timers/network/DOM state across renders.
//
// HIDDEN INFORMATION
// ------------------
// Only seat 0 (the human) ever sees its own hand face-up, and only when
// `mySeat === 0`. Opponent hands are always plain card backs without any card
// role class, dataset or aria-label. Private Priest peeks are rendered only
// for entries whose `seat` equals `mySeat` (seat 0); spectators and other seats
// see no peek text or card data. Public discards, favor tokens, protection,
// Handmaid shields and the public log are visible to everyone.
//
// INTERACTION (exact legal move objects from `legalMoves`)
// ---------------------------------------------------------
//   - Tap a no-target card (Handmaid, Countess, Princess) in your hand to emit
//     its exact {type:'play', card} move.
//   - Tap a target card (Guard, Priest, Baron, Prince, King) to select it via
//     onSelect({kind:'card', card}); target buttons appear in the center and
//     targetable seat panels glow. Cancel emits onSelect(null).
//   - Tapping a target for Priest/Baron/Prince/King emits its exact
//     {type:'play', card, target} move and clears the selection.
//   - Guard target tap emits onSelect({kind:'card', card:'guard', target}),
//     then seven guess buttons appear; tapping a guess emits the exact
//     {type:'play', card:'guard', target, guess} move.
// Everything is disabled for spectators, non-turn states, non-interactive
// renders and finished matches.

import {
  CARD_TYPES,
  CARD_LABELS,
  CARD_VALUES,
  GUESS_CARDS,
  SEAT_DIRECTIONS,
  cardLabel,
  seatName
} from '../games/love-letter.js';
import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SEATS = [0, 1, 2, 3];
const OPPONENTS = getOpponents('love-letter');
const DIFFICULTY_BY_SEAT = [null, 'easy', 'regular', 'pro'];

const CARD_GLYPHS = {
  guard: '🛡',
  priest: '👁',
  baron: '⚖',
  handmaid: '🌙',
  prince: '🤴',
  king: '♚',
  countess: '♛',
  princess: '💗'
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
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

function cardFace(card, extraClass, asButton) {
  const node = el(asButton ? 'button' : 'div', `ll-card ll-card-face role-${card}${extraClass ? ` ${extraClass}` : ''}`);
  if (asButton) node.type = 'button';
  node.dataset.card = card;
  node.setAttribute('aria-label', `${cardLabel(card)} (value ${CARD_VALUES[card]})`);
  node.append(el('span', 'll-card-value', CARD_VALUES[card]));
  node.append(el('span', 'll-card-glyph', CARD_GLYPHS[card] || '?'));
  node.append(el('span', 'll-card-name', cardLabel(card)));
  return node;
}

function cardBack(extraClass, label) {
  const node = el('div', `ll-card ll-card-back${extraClass ? ` ${extraClass}` : ''}`);
  node.setAttribute('aria-label', label || 'Hidden card');
  node.append(el('span', 'll-card-back-mark', '♥'));
  return node;
}

function parseSelection(selectedFrom) {
  const sel = { card: null, target: null, guess: null };
  if (typeof selectedFrom === 'string' && CARD_TYPES.includes(selectedFrom)) {
    sel.card = selectedFrom;
    return sel;
  }
  if (selectedFrom && typeof selectedFrom === 'object' && !Array.isArray(selectedFrom)) {
    if (typeof selectedFrom.card === 'string' && CARD_TYPES.includes(selectedFrom.card)) {
      sel.card = selectedFrom.card;
    } else if (typeof selectedFrom.value === 'string' && CARD_TYPES.includes(selectedFrom.value)) {
      sel.card = selectedFrom.value;
    }
    if (Number.isInteger(selectedFrom.target)) sel.target = selectedFrom.target;
    if (typeof selectedFrom.guess === 'string' && GUESS_CARDS.includes(selectedFrom.guess)) {
      sel.guess = selectedFrom.guess;
    }
  }
  return sel;
}

function buildWinnerBanner(state, mySeat) {
  const winnerSeat = Number.isInteger(state.winningSeat)
    ? state.winningSeat
    : state.winner === 0
      ? 0
      : null;
  const banner = el('div', 'll-winner');
  banner.dataset.winner = String(winnerSeat === null ? state.winner : winnerSeat);
  if (mySeat === 0 && state.winner === 0) banner.classList.add('is-win');
  else if (mySeat === null) banner.classList.add('is-neutral');
  else banner.classList.add('is-lose');
  const title =
    state.winnerLabel ||
    (state.winner === 0
      ? 'You win the favor of the court!'
      : winnerSeat === null
        ? 'Match finished'
        : `${seatName(winnerSeat)} wins the match`);
  banner.append(el('strong', 'll-winner-title', title));
  banner.append(
    el(
      'span',
      'll-winner-sub',
      mySeat === 0 && state.winner === 0
        ? 'First to the favor target — a winning match!'
        : mySeat === null
          ? 'Match finished — spectating.'
          : 'Better luck in the next match.'
    )
  );
  return banner;
}

function buildPrompt(state, canAct, mySeat, sel, targetOrder) {
  const turn = Number.isInteger(state.turn) && state.turn >= 0 && state.turn < 4 ? state.turn : 0;
  const turnName = seatTitle(turn);
  let text;
  if (canAct) {
    if (sel.card) {
      if (sel.card === 'guard') {
        if (sel.target !== null) {
          text = `Guard: guess ${seatTitle(sel.target)}'s card.`;
        } else {
          text = 'Guard: choose a target.';
        }
      } else {
        text = `${cardLabel(sel.card)}: choose a target.`;
      }
    } else {
      text = 'Your turn — choose one of your cards to play.';
    }
  } else if (mySeat === null) {
    text = `Spectating — ${turnName} (${SEAT_DIRECTIONS[turn] || ''}) is taking a turn.`;
  } else {
    text = `${turnName} (${SEAT_DIRECTIONS[turn] || ''}) is taking a turn…`;
  }
  const prompt = el('div', `ll-prompt${canAct ? ' is-you' : ''}`, text);
  return prompt;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-love-letter';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const rawLegal = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 ? 0 : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;

  if (
    !state ||
    !Array.isArray(state.hands) ||
    state.hands.length !== SEATS.length ||
    state.hands.some((hand) => !Array.isArray(hand))
  ) {
    const shell = el('div', 'll-shell is-empty');
    shell.append(el('p', 'll-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const finished = state.status === 'finished' || state.phase === 'finished';
  const turn =
    Number.isInteger(state.turn) && state.turn >= 0 && state.turn < SEATS.length ? state.turn : 0;
  const tokens = SEATS.map((seat) =>
    Array.isArray(state.tokens) && Number.isFinite(state.tokens[seat]) ? state.tokens[seat] : 0
  );
  const target =
    Number.isInteger(state.target) && state.target >= 1 ? state.target : 4;
  const round = Number.isInteger(state.round) && state.round >= 1 ? state.round : 1;
  const moveCount = Number.isInteger(state.moveCount) ? state.moveCount : 0;
  const eliminated = SEATS.map((seat) =>
    Boolean(Array.isArray(state.eliminated) ? state.eliminated[seat] : state.hands[seat].length === 0)
  );
  const protectedSeats = SEATS.map((seat) =>
    Boolean(Array.isArray(state.protected) ? state.protected[seat] : false)
  );
  const hands = SEATS.map((seat) => state.hands[seat].slice());
  const discard = Array.isArray(state.discard)
    ? state.discard.filter((card) => CARD_TYPES.includes(card))
    : [];
  const log = Array.isArray(state.log) ? state.log : [];
  const lastRound =
    state.lastRound && typeof state.lastRound === 'object' ? state.lastRound : null;

  const canAct =
    interactive && !finished && mySeat === 0 && turn === 0 && onMove !== null;

  // Exact legal play moves indexed for UI only.
  const legalPlays = rawLegal.filter(
    (move) => move && typeof move === 'object' && move.type === 'play' && CARD_TYPES.includes(move.card)
  );
  const playsByCard = new Map();
  for (const move of legalPlays) {
    if (!playsByCard.has(move.card)) playsByCard.set(move.card, []);
    playsByCard.get(move.card).push(move);
  }
  const movesFor = (card) => playsByCard.get(card) || [];
  const cardPlayable = (card) => movesFor(card).length > 0;

  // Parse/validate selection (only for the human seat while it can act).
  let sel = { card: null, target: null, guess: null };
  if (canAct) {
    const parsed = parseSelection(opts.selectedFrom);
    if (parsed.card && cardPlayable(parsed.card)) {
      sel = parsed;
      const cardMoves = movesFor(parsed.card);
      const targetList = [];
      for (const move of cardMoves) {
        if (Number.isInteger(move.target) && !targetList.includes(move.target)) {
          targetList.push(move.target);
        }
      }
      if (parsed.card === 'guard') {
        if (sel.target !== null && !targetList.includes(sel.target)) {
          sel.target = null;
          sel.guess = null;
        }
        if (sel.target !== null && sel.guess !== null) {
          const hasGuess = cardMoves.some(
            (move) => move.target === sel.target && move.guess === sel.guess
          );
          if (!hasGuess) sel.guess = null;
        }
      } else {
        sel.target = null;
        sel.guess = null;
      }
      if (targetList.length === 0) {
        // No-target cards (Handmaid/Countess/Princess) play directly; ignore stale selections.
        sel = { card: null, target: null, guess: null };
      }
    }
  }

  const selectedMoves = sel.card ? movesFor(sel.card) : [];
  const targetOrder = [];
  for (const move of selectedMoves) {
    if (Number.isInteger(move.target) && !targetOrder.includes(move.target)) {
      targetOrder.push(move.target);
    }
  }
  const guessOrder = [];
  if (sel.card === 'guard' && sel.target !== null) {
    for (const guess of GUESS_CARDS) {
      if (
        selectedMoves.some((move) => move.target === sel.target && move.guess === guess)
      ) {
        guessOrder.push(guess);
      }
    }
  }

  function emit(move) {
    if (!canAct || !move || !onMove) return;
    onMove(move);
  }

  function select(value) {
    if (!onSelect) return;
    onSelect(value);
  }

  // ------------------------------- Header --------------------------------
  const shell = el('div', 'll-shell');
  shell.dataset.phase = finished ? 'finished' : 'play';
  if (finished) shell.classList.add('is-finished');

  const head = el('header', 'll-head');
  const titleWrap = el('div', 'll-title-wrap');
  titleWrap.append(el('h2', 'll-title', 'Love Letter'));
  titleWrap.append(el('span', 'll-round', `Round ${round}`));
  head.append(titleWrap);

  const headMeta = el('div', 'll-head-meta');
  headMeta.append(el('span', 'll-target-chip', `First to ${target} ♥`));
  if (lastRound) {
    const winnerText =
      lastRound.winner === null || lastRound.winner === undefined
        ? 'No winner'
        : `${seatTitle(lastRound.winner)} won`;
    headMeta.append(
      el('span', 'll-lastround-chip', `R${lastRound.round}: ${winnerText}`)
    );
  }
  headMeta.append(el('span', 'll-phase-chip', finished ? 'Finished' : 'Playing'));
  headMeta.append(el('span', 'll-move-chip', `Move ${moveCount}`));
  head.append(headMeta);
  shell.append(head);

  // ------------------------------- Table ---------------------------------
  const table = el('div', 'll-table');

  const center = el('section', 'll-center');
  if (finished) {
    center.append(buildWinnerBanner(state, mySeat));
  } else {
    center.append(buildPrompt(state, canAct, mySeat, sel, targetOrder));
  }

  const controls = el('div', 'll-controls');
  if (!finished && mySeat === 0 && sel.card) {
    const hintText =
      sel.card === 'guard'
        ? sel.target === null
          ? 'Choose a target for Guard.'
          : `Choose a guess for ${seatTitle(sel.target)}.`
        : `Choose a target for ${cardLabel(sel.card)}.`;
    controls.append(el('p', 'll-target-hint', hintText));

    if (sel.card === 'guard' && sel.target !== null) {
      const row = el('div', 'll-choice-row');
      for (const guess of guessOrder) {
        const move = selectedMoves.find(
          (candidate) => candidate.target === sel.target && candidate.guess === guess
        );
        if (!move) continue;
        const btn = el('button', 'll-guess-btn');
        btn.type = 'button';
        btn.dataset.guess = guess;
        btn.dataset.target = String(sel.target);
        btn.disabled = !canAct;
        btn.setAttribute('aria-label', `Guess ${cardLabel(guess)}`);
        btn.append(el('span', 'll-guess-glyph', CARD_GLYPHS[guess] || '?'));
        btn.append(el('span', 'll-guess-label', cardLabel(guess)));
        btn.addEventListener('click', () => {
          if (!canAct) return;
          signalSelect(null);
          emit(move);
        });
        row.append(btn);
      }
      controls.append(row);
    } else if (targetOrder.length > 0) {
      const row = el('div', 'll-choice-row');
      for (const targetSeat of targetOrder) {
        const isProtected =
          targetSeat !== 0 && protectedSeats[targetSeat] && targetSeat !== turn;
        const label =
          targetSeat === 0
            ? `Yourself${isProtected ? ' (protected)' : ''}`
            : `${seatTitle(targetSeat)}${isProtected ? ' (protected)' : ''}`;
        const btn = el('button', 'll-target-btn');
        btn.type = 'button';
        btn.dataset.target = String(targetSeat);
        btn.disabled = !canAct;
        btn.setAttribute('aria-label', `Target ${label}`);
        btn.append(el('span', 'll-target-glyph', '◎'));
        btn.append(el('span', 'll-target-label', label));
        if (sel.card === 'guard' && sel.target === targetSeat) {
          btn.classList.add('is-selected');
          btn.setAttribute('aria-pressed', 'true');
        }
        btn.addEventListener('click', () => {
          if (!canAct) return;
          if (sel.card === 'guard') {
            select({ kind: 'card', card: 'guard', target: targetSeat });
            return;
          }
          const move = selectedMoves.find(
            (candidate) => candidate.target === targetSeat && candidate.guess === undefined
          );
          if (!move) return;
          signalSelect(null);
          emit(move);
        });
        row.append(btn);
      }
      controls.append(row);
    }

    const cancel = el('button', 'll-cancel-btn', sel.target !== null ? 'Back to targets' : 'Cancel');
    cancel.type = 'button';
    cancel.disabled = !canAct;
    cancel.addEventListener('click', () => {
      if (!canAct) return;
      if (sel.card === 'guard' && sel.target !== null) {
        select({ kind: 'card', card: 'guard' });
      } else {
        select(null);
      }
    });
    controls.append(cancel);
  }
  if (controls.children.length > 0) center.append(controls);

  // Private peeks (own seat only).
  let ownPeeks = [];
  if (mySeat === 0 && !finished && Array.isArray(state.peeks)) {
    for (const entry of state.peeks) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.seat !== 0) continue; // never reveal other seats' private peeks
      if (!CARD_TYPES.includes(entry.card)) continue;
      if (!Number.isInteger(entry.target) || entry.target < 0 || entry.target >= SEATS.length) {
        continue;
      }
      ownPeeks.push({ target: entry.target, card: entry.card });
    }
  }
  if (ownPeeks.length > 0) {
    const peekWrap = el('div', 'll-peeks');
    peekWrap.append(el('div', 'll-peeks-title', 'Your private peeks'));
    const peekList = el('div', 'll-peek-list');
    for (const peek of ownPeeks.slice(-4).reverse()) {
      const chip = el(
        'span',
        `ll-peek role-${peek.card}`,
        `You saw ${seatTitle(peek.target)}: ${cardLabel(peek.card)}`
      );
      chip.dataset.target = String(peek.target);
      chip.dataset.card = peek.card;
      peekList.append(chip);
    }
    peekWrap.append(peekList);
    center.append(peekWrap);
  }

  // Public discard pile.
  const discardWrap = el('div', 'll-discard-wrap');
  discardWrap.append(el('div', 'll-discard-title', `Discards (${discard.length})`));
  const discardList = el('div', 'll-discard');
  for (const card of discard) {
    discardList.append(cardFace(card, 'll-discard-card', false));
  }
  if (discard.length === 0) {
    discardList.append(el('span', 'll-discard-empty', 'No cards played yet.'));
  }
  discardWrap.append(discardList);
  center.append(discardWrap);

  // Public log (newest first, capped).
  const logWrap = el('div', 'll-log-wrap');
  logWrap.append(el('div', 'll-log-title', 'Public log'));
  const logList = el('div', 'll-log');
  logList.setAttribute('role', 'log');
  logList.setAttribute('aria-live', 'polite');
  const recent = log.slice(-40).reverse();
  for (const entry of recent) {
    const text = entry && typeof entry === 'object' ? entry.text : String(entry);
    const kind = entry && typeof entry === 'object' && entry.kind ? entry.kind : 'info';
    logList.append(el('div', `ll-log-line kind-${kind}`, text || ''));
  }
  if (recent.length === 0) logList.append(el('div', 'll-log-line kind-system', 'No turns yet.'));
  logWrap.append(logList);
  center.append(logWrap);

  table.append(center);

  // ------------------------------- Seats ---------------------------------
  for (const seat of SEATS) {
    const hand = hands[seat];
    const isMe = mySeat === 0 && seat === 0;
    const isTurn = !finished && turn === seat;
    const isOut = eliminated[seat] || hand.length === 0;
    const isProtected = protectedSeats[seat] && !isOut && !finished;
    const isTargetable = canAct && sel.card !== null && targetOrder.includes(seat);
    const isWinner = finished && Number.isInteger(state.winningSeat) && state.winningSeat === seat;
    const isOwnHand = mySeat === 0 && seat === 0;

    const section = el('section', `ll-seat ll-seat-${seat}`);
    section.dataset.seat = String(seat);
    if (isMe) section.classList.add('is-me');
    if (isTurn) section.classList.add('is-turn');
    if (isOut) section.classList.add('is-eliminated');
    if (isProtected) section.classList.add('is-protected');
    if (isTargetable) section.classList.add('is-targetable');
    if (sel.card === 'guard' && sel.target === seat) section.classList.add('is-targeted');
    if (isWinner) section.classList.add('is-winner');

    const top = el('div', 'll-seat-top');
    const identity = el('div', 'll-seat-identity');
    identity.append(el('span', 'll-seat-name', seatTitle(seat)));
    identity.append(el('span', 'll-seat-sub', seatSubtitle(seat)));
    top.append(identity);

    const favor = el('span', 'll-favor');
    favor.dataset.tokens = String(tokens[seat]);
    favor.dataset.target = String(target);
    favor.setAttribute('aria-label', `${seatTitle(seat)} has ${tokens[seat]} of ${target} favor tokens`);
    favor.append(el('span', 'll-favor-heart', '♥'));
    favor.append(el('span', 'll-favor-count', `${tokens[seat]}/${target}`));
    top.append(favor);
    section.append(top);

    const tags = el('div', 'll-tags');
    if (isTurn) tags.append(el('span', 'll-tag ll-turn-tag', 'Turn'));
    if (isProtected) tags.append(el('span', 'll-tag ll-protected-tag', '🌙 Handmaid'));
    if (isOut && !finished) tags.append(el('span', 'll-tag ll-out-tag', 'Out'));
    if (finished && isWinner) tags.append(el('span', 'll-tag ll-winner-tag', 'Winner'));
    if (tags.children.length > 0) section.append(tags);

    const handEl = el('div', 'll-hand');
    handEl.setAttribute('aria-label', `${seatTitle(seat)} hand`);
    if (hand.length === 0) {
      handEl.append(el('span', 'll-empty-hand', finished ? 'No cards' : 'Out of the round'));
    } else if (isOwnHand) {
      hand.forEach((card, index) => {
        const playable = canAct && cardPlayable(card);
        const button = cardFace(card, 'll-hand-card', true);
        button.dataset.cardIndex = String(index);
        button.disabled = !playable;
        if (sel.card === card) {
          button.classList.add('is-selected');
          button.setAttribute('aria-pressed', 'true');
        } else {
          button.setAttribute('aria-pressed', 'false');
        }
        const forced =
          canAct &&
          hand.includes('countess') &&
          (hand.includes('king') || hand.includes('prince'));
        if (forced && card === 'countess') button.classList.add('is-forced');
        if (forced && card !== 'countess') button.classList.add('is-unplayable');
        if (canAct && !cardPlayable(card)) {
          button.title = forced ? 'Countess must be played' : 'Unavailable';
          button.setAttribute('aria-label', `${cardLabel(card)} (must play Countess)`);
        }
        if (playable) {
          button.addEventListener('click', () => {
            if (!canAct) return;
            const cardMoves = movesFor(card);
            if (cardMoves.length === 0) return;
            const hasTargets = cardMoves.some((move) => Number.isInteger(move.target));
            if (!hasTargets) {
              if (sel.card) signalSelect(null);
              emit(cardMoves[0]);
              return;
            }
            if (sel.card === card) {
              if (sel.target !== null) {
                signalSelect({ kind: 'card', card });
              } else {
                signalSelect(null);
              }
            } else {
              signalSelect({ kind: 'card', card });
            }
          });
        }
        handEl.append(button);
      });
    } else {
      for (let i = 0; i < hand.length; i += 1) {
        handEl.append(cardBack('', `${seatTitle(seat)} hidden card`));
      }
    }
    section.append(handEl);
    table.append(section);
  }

  function signalSelect(value) {
    if (onSelect) onSelect(value);
  }

  shell.append(table);
  boardEl.append(shell);
}

export default render;
