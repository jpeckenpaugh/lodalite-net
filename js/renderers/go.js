// Go renderer — responsive 9x9 board, HUD, captures, pass control, territory
// score breakdown and winner banner. DOM-only; renders completely from
// state/legalMoves on every call.

import {
  SIZE,
  SEAT_NAMES,
  STAR_POINTS,
  KOMI,
  territoryMap
} from '../games/go.js';

const STAR_KEYS = new Set(STAR_POINTS.map((p) => `${p.r},${p.c}`));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function formatScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function legalKey(r, c) {
  return `${r},${c}`;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    mySeat = null,
    onMove
  } = options;

  boardEl.className = 't-board game-go';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'go-shell is-empty');
    shell.appendChild(el('p', 'go-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const passes = Number.isInteger(state.passes) ? state.passes : 0;
  const captures = Array.isArray(state.captures) ? state.captures : [0, 0];
  const seat0Captures = Number.isFinite(captures[0]) ? captures[0] : 0;
  const seat1Captures = Number.isFinite(captures[1]) ? captures[1] : 0;
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const scores = state.scores && typeof state.scores === 'object' ? state.scores : null;

  const legalPlace = new Map();
  let passMove = null;
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'pass') {
        if (!passMove) passMove = move;
        continue;
      }
      if (move.type !== 'place' || !isInt(move.r) || !isInt(move.c)) continue;
      if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE) continue;
      legalPlace.set(legalKey(move.r, move.c), move);
    }
  }

  const viewerSeat = mySeat === 0 || mySeat === 1 ? mySeat : null;
  const canAct = Boolean(
    interactive &&
      !finished &&
      viewerSeat !== null &&
      viewerSeat === turn &&
      typeof onMove === 'function'
  );

  const shell = el('div', 'go-shell');

  // ------------------------------- HUD ------------------------------------
  const hud = el('div', 'go-hud');

  const players = el('div', 'go-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && winner === seat;
    const card = el('div', 'go-player');
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (viewerSeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const disc = el('span', `go-disc go-disc-small seat-${seat}`);
    disc.setAttribute('aria-hidden', 'true');
    card.appendChild(disc);

    const copy = el('div', 'go-player-copy');
    const nameRow = el('div', 'go-player-name-row');
    nameRow.appendChild(el('span', 'go-player-name', SEAT_NAMES[seat]));
    if (viewerSeat === seat) nameRow.appendChild(el('span', 'go-you-tag', 'You'));
    copy.appendChild(nameRow);
    copy.appendChild(
      el(
        'span',
        'go-player-captures',
        `Captures ${seat === 0 ? seat0Captures : seat1Captures}`
      )
    );
    card.appendChild(copy);

    let total = '';
    if (finished && scores) {
      total = formatScore(seat === 0 ? scores.black : scores.white);
    }
    const scoreNode = el('span', 'go-player-score', total);
    if (!total) scoreNode.classList.add('is-hidden');
    card.appendChild(scoreNode);

    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'go-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (winner === null) {
      statusText = 'Game over';
    } else {
      statusText = `${SEAT_NAMES[winner]} wins`;
      if (viewerSeat === winner) statusDetail = 'You win!';
      else if (viewerSeat !== null) statusDetail = 'You lose';
      else statusDetail = 'Spectating';
    }
  } else if (canAct) {
    statusText = 'Your turn';
    statusDetail =
      passes === 1
        ? `${SEAT_NAMES[1 - turn]} passed — pass to end`
        : 'Tap an intersection to place a stone';
  } else if (viewerSeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = passes === 1 ? `${SEAT_NAMES[1 - turn]} passed` : 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail =
      passes === 1
        ? `${SEAT_NAMES[1 - turn]} passed — ${SEAT_NAMES[turn]} to move`
        : `${SEAT_NAMES[turn]} to move`;
  }

  status.appendChild(el('span', 'go-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'go-status-detail', statusDetail));
  if (!finished) {
    const turnDisc = el('span', `go-disc go-turn-disc seat-${turn}`);
    turnDisc.setAttribute('aria-hidden', 'true');
    status.appendChild(turnDisc);
  }
  hud.appendChild(status);

  // Score / territory breakdown.
  const scoreBar = el('div', 'go-scorebar');
  if (finished && scores) {
    scoreBar.classList.add('is-finished');
    scoreBar.appendChild(
      el(
        'span',
        'go-score-main',
        `Black ${formatScore(scores.black)} · White ${formatScore(scores.white)}`
      )
    );
    const komi = Number.isFinite(scores.komi) ? scores.komi : KOMI;
    scoreBar.appendChild(
      el(
        'span',
        'go-score-detail',
        `B ${scores.blackStones ?? 0} stones + ${scores.blackTerritory ?? 0} territory · ` +
          `W ${scores.whiteStones ?? 0} + ${scores.whiteTerritory ?? 0} + ${formatScore(komi)} komi`
      )
    );
  } else {
    scoreBar.appendChild(
      el('span', 'go-score-main', `Area scoring · Komi ${formatScore(KOMI)}`)
    );
    scoreBar.appendChild(
      el(
        'span',
        'go-score-detail',
        `Consecutive passes: ${passes} · Captures B ${seat0Captures} / W ${seat1Captures}`
      )
    );
  }
  hud.appendChild(scoreBar);

  // Controls.
  const controls = el('div', 'go-controls');
  const passButton = el('button', 'go-pass', 'Pass');
  passButton.type = 'button';
  passButton.dataset.action = 'pass';
  if (canAct && passMove) {
    passButton.disabled = false;
    passButton.addEventListener('click', () => {
      if (typeof onMove === 'function') onMove(passMove);
    });
  } else {
    passButton.disabled = true;
  }
  controls.appendChild(passButton);
  hud.appendChild(controls);

  shell.appendChild(hud);

  // ------------------------------ Board -----------------------------------
  const stage = el('div', 'go-stage');
  const grid = el('div', 'go-board');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Go board, 9 by 9');

  const last = state.lastMove;
  const lastPlace =
    last && last.type === 'place' && isInt(last.r) && isInt(last.c)
      ? { r: last.r, c: last.c }
      : null;

  let territory = null;
  if (finished) {
    try {
      territory = territoryMap(board);
    } catch {
      territory = null;
    }
  }

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const raw = board[r] ? board[r][c] : null;
      const occupant = raw === 0 || raw === 1 ? raw : null;
      const move = legalPlace.get(legalKey(r, c));
      const cell = el('button', 'go-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      if (r === 0) cell.classList.add('is-top-edge');
      if (r === SIZE - 1) cell.classList.add('is-bottom-edge');
      if (c === 0) cell.classList.add('is-left-edge');
      if (c === SIZE - 1) cell.classList.add('is-right-edge');

      let label = `Row ${r + 1}, column ${c + 1}: `;

      if (STAR_KEYS.has(`${r},${c}`)) {
        const star = el('span', 'go-star');
        star.setAttribute('aria-hidden', 'true');
        cell.appendChild(star);
      }

      if (lastPlace && lastPlace.r === r && lastPlace.c === c) {
        cell.classList.add('is-last');
      }
      if (state.ko && state.ko.r === r && state.ko.c === c && !finished) {
        cell.classList.add('is-ko');
      }

      if (occupant !== null) {
        cell.classList.add('has-stone');
        const stone = el('span', `go-stone seat-${occupant}`);
        stone.setAttribute('aria-hidden', 'true');
        cell.appendChild(stone);
        label += `${SEAT_NAMES[occupant]} stone`;
        cell.disabled = true;
      } else {
        const owner = territory ? territory[r][c] : null;
        if (owner === 0 || owner === 1) {
          cell.classList.add('is-territory');
          cell.classList.add(`territory-${owner}`);
          const marker = el('span', `go-territory territory-${owner}`);
          marker.setAttribute('aria-hidden', 'true');
          cell.appendChild(marker);
          label += `${SEAT_NAMES[owner]} territory`;
        } else if (canAct && move) {
          cell.classList.add('is-legal');
          const hint = el('span', 'go-hint');
          hint.setAttribute('aria-hidden', 'true');
          cell.appendChild(hint);
          label += 'legal move';
          cell.disabled = false;
          cell.addEventListener('click', () => {
            if (typeof onMove === 'function') onMove(move);
          });
        } else {
          label += 'empty';
          cell.disabled = true;
        }
      }

      if (finished) cell.disabled = true;

      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', label);
      grid.appendChild(cell);
    }
  }

  stage.appendChild(grid);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
