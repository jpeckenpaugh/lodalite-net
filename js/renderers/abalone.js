// Abalone renderer — 61-cell pointy-top hex board with marbles, group
// selection, direction pad and destination tapping. DOM-only; rebuilds the
// whole board from state/legalMoves/selectedFrom on every call.
//
// Interaction:
//   - Tap/click one of your marbles to select it (onSelect([id])).
//   - Tap an adjacent own marble to extend the group into a contiguous straight
//     line of up to 3 marbles (onSelect([ids tail..head])). Tapping a selected
//     end marble shrinks the group; tapping a lone selected marble clears it
//     (onSelect(null)).
//   - With a group selected, the legal moves for that exact group appear as
//     highlighted destination hexes and enabled direction buttons. Tapping
//     either emits onMove(exact legal move object from legalMoves).

import {
  CELLS,
  BOARD_SIZE,
  WIN_EJECTIONS,
  DIRECTIONS,
  neighbor
} from '../games/abalone.js';

const W = 100;
const H_ROW = 86.6025403784;
const HEX_H = 115.4700538379;
const VIEW_W = 900;
const VIEW_H = 2 * 4 * H_ROW + HEX_H;

const ARROWS = {
  e: '→',
  ne: '↗',
  nw: '↖',
  w: '←',
  sw: '↙',
  se: '↘'
};

const DIR_LABELS = {
  e: 'east',
  ne: 'north-east',
  nw: 'north-west',
  w: 'west',
  sw: 'south-west',
  se: 'south-east'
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

function parseSelection(selectedFrom) {
  let arr = null;
  if (Array.isArray(selectedFrom)) arr = selectedFrom;
  else if (selectedFrom && typeof selectedFrom === 'object' && Array.isArray(selectedFrom.marbles)) {
    arr = selectedFrom.marbles;
  } else if (isInt(selectedFrom)) arr = [selectedFrom];
  if (!arr) return [];
  const out = [];
  for (const id of arr) {
    if (!isInt(id) || id < 0 || id >= BOARD_SIZE) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// Validate and order a selection into a contiguous straight own line of 1..3.
function normalizeSelection(board, seat, ids) {
  const unique = [];
  for (const id of ids) {
    if (!isInt(id) || id < 0 || id >= BOARD_SIZE) return null;
    if (unique.includes(id)) return null;
    if (board[id] !== seat) return null;
    unique.push(id);
  }
  if (unique.length < 1 || unique.length > 3) return null;
  if (unique.length === 1) return unique;
  for (const start of unique) {
    for (const dir of DIRECTIONS) {
      const seq = [start];
      let cur = start;
      let ok = true;
      for (let i = 1; i < unique.length; i += 1) {
        cur = neighbor(cur, dir);
        if (cur === null || !unique.includes(cur)) {
          ok = false;
          break;
        }
        seq.push(cur);
      }
      if (ok && seq.length === unique.length) return seq;
    }
  }
  return null;
}

function sameCells(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (const id of a) {
    if (!b.includes(id)) return false;
  }
  return true;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    selectedFrom = null,
    mySeat = null,
    onMove,
    onSelect
  } = options;

  boardEl.className = 't-board game-abalone';
  boardEl.replaceChildren();

  const shell = el('div', 'ab-shell');

  if (
    !state ||
    typeof state !== 'object' ||
    !Array.isArray(state.board) ||
    state.board.length !== BOARD_SIZE
  ) {
    shell.appendChild(el('div', 'ab-empty', 'Waiting for the board…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const seatKnown = mySeat === 0 || mySeat === 1;
  const spectator = !seatKnown;
  const turn = state.turn === 1 ? 1 : 0;
  shell.classList.add(`is-turn-${turn}`);
  const canPlay = Boolean(interactive) && playing && seatKnown && turn === mySeat;
  const ejected = Array.isArray(state.ejected)
    ? [Number(state.ejected[0]) || 0, Number(state.ejected[1]) || 0]
    : [0, 0];

  const labelFor = (seat) => {
    if (seatKnown) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? 'South' : 'Guest';
  };

  const winnerText = () => {
    if (state.winner !== 0 && state.winner !== 1) {
      return state.winnerLabel || 'Draw';
    }
    if (seatKnown && state.winner === mySeat) return 'You win!';
    return `${labelFor(state.winner)} wins!`;
  };

  // Selection only applies while the local human can act.
  let selection = [];
  if (canPlay) {
    const raw = parseSelection(selectedFrom);
    if (raw.length > 0) {
      const normalized = normalizeSelection(board, mySeat, raw);
      if (normalized) selection = normalized;
    }
  }

  // Map legal moves matching the selected group to direction and destination.
  const dirToMove = new Map();
  const destToMove = new Map();
  const legal = Array.isArray(legalMoves) ? legalMoves : [];
  if (canPlay && selection.length > 0) {
    for (const move of legal) {
      if (!move || typeof move !== 'object') continue;
      if (!DIRECTIONS.includes(move.dir)) continue;
      if (!sameCells(move.marbles, selection)) continue;
      if (!Array.isArray(move.marbles) || move.marbles.length === 0) continue;
      const head = move.marbles[move.marbles.length - 1];
      const dest = neighbor(head, move.dir);
      if (dest === null) continue;
      if (!dirToMove.has(move.dir)) dirToMove.set(move.dir, move);
      if (!destToMove.has(dest)) destToMove.set(dest, move);
    }
  }

  const selectedSet = new Set(selection);
  const lastSet = new Set();
  if (state.lastMove && typeof state.lastMove === 'object' && Array.isArray(state.lastMove.marbles)) {
    const ldir = state.lastMove.dir;
    if (DIRECTIONS.includes(ldir)) {
      for (const id of state.lastMove.marbles) {
        const dest = neighbor(id, ldir);
        if (dest !== null) lastSet.add(dest);
      }
    }
  }

  const emitMove = (move) => {
    if (move && typeof onMove === 'function') onMove(move);
  };
  const emitSelect = (value) => {
    if (typeof onSelect === 'function') onSelect(value);
  };

  // ------------------------------ Top HUD ------------------------------
  const top = el('div', 'ab-top');
  const players = el('div', 'ab-players');
  for (let seat = 0; seat < 2; seat += 1) {
    const count = ejected[seat];
    const card = el('div', `ab-player is-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    card.setAttribute(
      'aria-label',
      `${labelFor(seat)}: ${count} of ${WIN_EJECTIONS} opponent marbles ejected`
    );

    card.appendChild(el('span', `ab-dot is-seat-${seat}`));
    card.appendChild(el('span', 'ab-name', labelFor(seat)));
    card.appendChild(el('span', 'ab-eject', `${count}/${WIN_EJECTIONS}`));

    const pips = el('span', 'ab-pips');
    pips.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < WIN_EJECTIONS; i += 1) {
      const pip = el('i', `ab-pip${i < count ? ' is-filled' : ''}`);
      pips.appendChild(pip);
    }
    card.appendChild(pips);
    players.appendChild(card);
  }
  top.appendChild(players);

  const status = el('div', 'ab-status');
  if (finished) {
    status.classList.add('is-finished');
    status.textContent = winnerText();
  } else if (canPlay) {
    if (selection.length === 0) {
      status.textContent = 'Your turn — select a marble or group';
    } else if (dirToMove.size === 0) {
      status.textContent = 'No move for that group — pick another';
    } else {
      status.textContent = `Your turn — choose a direction (${dirToMove.size})`;
    }
  } else if (spectator) {
    status.textContent = `${labelFor(turn)} to move`;
  } else {
    status.textContent = `${labelFor(turn)}'s turn`;
  }
  top.appendChild(status);
  shell.appendChild(top);

  // ------------------------------- Board -------------------------------
  const main = el('div', 'ab-main');
  const boardWrap = el('div', `ab-board is-turn-${turn}${canPlay ? ' is-mine' : ''}`);
  boardWrap.setAttribute('role', 'grid');
  boardWrap.setAttribute('aria-label', 'Abalone hex board');

  for (const cell of CELLS) {
    const id = cell.id;
    const px = VIEW_W / 2 + cell.x * W;
    const py = VIEW_H / 2 + cell.r * H_ROW;
    const owner = board[id];

    const btn = el('button', 'ab-cell');
    btn.setAttribute('type', 'button');
    btn.setAttribute('data-cell', String(id));
    btn.style.left = `${((px / VIEW_W) * 100).toFixed(3)}%`;
    btn.style.top = `${((py / VIEW_H) * 100).toFixed(3)}%`;
    btn.style.width = `${((W / VIEW_W) * 100 * 0.965).toFixed(3)}%`;
    btn.style.height = `${((HEX_H / VIEW_H) * 100 * 0.965).toFixed(3)}%`;

    if (owner === 0 || owner === 1) {
      btn.classList.add(`is-seat-${owner}`, 'is-occupied');
    }
    if (selectedSet.has(id)) btn.classList.add('is-selected');
    if (lastSet.has(id)) btn.classList.add('is-last');
    if (canPlay && owner === mySeat) btn.classList.add('is-own');

    const destMove = canPlay ? destToMove.get(id) : null;
    if (destMove) {
      btn.classList.add('is-dest');
      const arrow = el('span', 'ab-arrow', ARROWS[destMove.dir] || '•');
      arrow.setAttribute('aria-hidden', 'true');
      btn.appendChild(arrow);
    }

    if (owner === 0 || owner === 1) {
      const marble = el('span', `ab-marble is-seat-${owner}`);
      marble.setAttribute('aria-hidden', 'true');
      btn.appendChild(marble);
    }

    const cellName = `Hex ${id + 1}`;
    if (owner === 0 || owner === 1) {
      btn.setAttribute(
        'aria-label',
        `${cellName}, ${owner === mySeat ? 'your' : 'opponent'} marble${destMove ? `, move ${DIR_LABELS[destMove.dir]}` : ''}`
      );
    } else {
      btn.setAttribute(
        'aria-label',
        `${cellName}${destMove ? `, move ${DIR_LABELS[destMove.dir]}` : ', empty'}`
      );
    }

    const selectable = canPlay && owner === mySeat && !destMove;
    if (canPlay && (selectable || destMove)) {
      btn.addEventListener('click', () => {
        if (destMove) {
          emitMove(destMove);
          return;
        }
        const idx = selection.indexOf(id);
        if (idx !== -1) {
          if (selection.length === 1) {
            emitSelect(null);
          } else if (idx === 0) {
            emitSelect(selection.slice(1));
          } else if (idx === selection.length - 1) {
            emitSelect(selection.slice(0, -1));
          } else {
            emitSelect([id]);
          }
          return;
        }
        if (selection.length === 0) {
          emitSelect([id]);
          return;
        }
        const extended = normalizeSelection(board, mySeat, [...selection, id]);
        if (extended) emitSelect(extended);
        else emitSelect([id]);
      });
    } else {
      btn.disabled = true;
    }
    boardWrap.appendChild(btn);
  }

  main.appendChild(boardWrap);
  shell.appendChild(main);

  // ------------------------------ Bottom -------------------------------
  const bottom = el('div', 'ab-bottom');
  const dirs = el('div', 'ab-dirs');
  for (const dir of DIRECTIONS) {
    const move = canPlay ? dirToMove.get(dir) : null;
    const btn = el('button', 'ab-dir');
    btn.setAttribute('type', 'button');
    btn.setAttribute('data-dir', dir);
    btn.setAttribute('aria-label', `Move ${DIR_LABELS[dir]}`);
    btn.textContent = ARROWS[dir];
    if (move) {
      btn.classList.add('is-active');
      btn.addEventListener('click', () => emitMove(move));
    } else {
      btn.disabled = true;
    }
    dirs.appendChild(btn);
  }
  bottom.appendChild(dirs);

  const hint = el('div', 'ab-hint');
  if (finished) {
    hint.textContent = `Ejected ${ejected[0]}–${ejected[1]}`;
  } else if (spectator) {
    hint.textContent = `${labelFor(turn)} to move`;
  } else if (!canPlay) {
    hint.textContent = "Opponent's turn";
  } else if (selection.length === 0) {
    hint.textContent = 'Tap a marble, tap a neighbour to group up to 3, then a direction';
  } else if (dirToMove.size === 0) {
    hint.textContent = 'That group is blocked — pick another marble';
  } else {
    hint.textContent = 'Tap a highlighted hex or direction button to move';
  }
  bottom.appendChild(hint);
  shell.appendChild(bottom);

  boardEl.appendChild(shell);
}

export default render;
