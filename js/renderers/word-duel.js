// Word Duel renderer — full-stage 15x15 crossword board with premium squares,
// HUD scores/turn/bag, hidden-rack safe rack tray and a tap-to-stage flow.
// Rebuilt completely from state/legalMoves/selectedFrom on every render.
//
// Staging state is carried through onSelect(value) as:
//   { tileId: number|null, placements: [{ r, c, letter, tileId }] }
// Flow: tap a rack tile -> tileId selected; tap an empty board cell -> tile is
// staged there and tileId clears; tap a staged board tile to take it back;
// Undo removes the last staged tile; Clear resets staging. Play is enabled
// only when the staged placements exactly match an entry in legalMoves; it
// emits that exact legal move object through onMove and clears staging with
// onSelect(null). Pass emits the exact pass move from legalMoves.
//
// Hidden information: mySeat 0/1 sees only their own rack faces; the opponent
// rack is shown only as a count. Spectators (mySeat null) see no rack faces.
// All controls are disabled when not interactive / not the viewer's turn /
// finished / spectator.

import {
  SIZE,
  PREMIUMS,
  letterValue,
  previewPlay,
  SEAT_NAMES
} from '../games/word-duel.js';

const PREMIUM_NAMES = {
  TW: 'Triple word',
  DW: 'Double word',
  TL: 'Triple letter',
  DL: 'Double letter'
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function add(parent, ...children) {
  for (const child of children) {
    if (child !== null && child !== undefined) parent.appendChild(child);
  }
  return parent;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (let r = 0; r < SIZE; r += 1) {
    if (!Array.isArray(board[r]) || board[r].length !== SIZE) return false;
  }
  return true;
}

function cellAt(board, r, c) {
  const cell = board[r] && board[r][c];
  if (!cell || typeof cell !== 'object') return null;
  const letter = typeof cell.letter === 'string' ? cell.letter.toUpperCase().slice(0, 1) : '';
  if (!/^[A-Z]$/.test(letter)) return null;
  return { letter, seat: cell.seat === 1 ? 1 : 0 };
}

function parseRacks(state) {
  const racks = Array.isArray(state.racks) ? state.racks : [];
  const out = [[], []];
  for (const seat of [0, 1]) {
    const list = Array.isArray(racks[seat]) ? racks[seat] : [];
    for (const tile of list) {
      if (!tile || typeof tile !== 'object') continue;
      const letter = typeof tile.letter === 'string' ? tile.letter.toUpperCase().slice(0, 1) : '';
      if (!/^[A-Z]$/.test(letter)) continue;
      out[seat].push({ id: tile.id, letter });
    }
  }
  return out;
}

function parseSelectedFrom(raw, myRack, board) {
  const result = { tileId: null, placements: [] };
  if (!raw) return result;
  let rawPlacements = [];
  let rawTileId = null;
  if (Array.isArray(raw)) {
    rawPlacements = raw;
  } else if (typeof raw === 'object') {
    rawPlacements = Array.isArray(raw.placements) ? raw.placements : [];
    if (isInt(raw.tileId)) rawTileId = raw.tileId;
    else if (isInt(raw.selectedTileId)) rawTileId = raw.selectedTileId;
    else if (raw.tileId === null) rawTileId = null;
  }
  const rackById = new Map();
  for (const tile of myRack) rackById.set(tile.id, tile);
  const usedTileIds = new Set();
  const usedCells = new Set();
  for (const entry of rawPlacements) {
    if (!entry || typeof entry !== 'object') continue;
    const { r, c } = entry;
    if (!isInt(r) || !isInt(c) || r < 0 || r >= SIZE || c < 0 || c >= SIZE) continue;
    const cellKey = `${r},${c}`;
    if (usedCells.has(cellKey) || board[r][c]) continue;
    let letter = typeof entry.letter === 'string' ? entry.letter.toUpperCase() : '';
    let tile = null;
    if (entry.tileId !== undefined && entry.tileId !== null) {
      const candidate = rackById.get(entry.tileId);
      if (candidate && !usedTileIds.has(candidate.id) && (!letter || candidate.letter === letter)) {
        tile = candidate;
      }
    }
    if (!tile) {
      if (!/^[A-Z]$/.test(letter)) continue;
      tile = myRack.find((candidate) => candidate.letter === letter && !usedTileIds.has(candidate.id)) || null;
    }
    if (!tile) continue;
    usedTileIds.add(tile.id);
    usedCells.add(cellKey);
    result.placements.push({ r, c, letter: tile.letter, tileId: tile.id });
    if (result.placements.length >= myRack.length) break;
  }
  if (rawTileId !== null) {
    const tile = rackById.get(rawTileId);
    if (tile && !usedTileIds.has(tile.id)) result.tileId = rawTileId;
  }
  return result;
}

function placementsKey(placements) {
  return placements
    .map((p) => `${p.r},${p.c}:${p.letter}`)
    .sort()
    .join('|');
}

function buildLegalMaps(legalMoves) {
  const playByKey = new Map();
  let passMove = null;
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'pass' && passMove === null) {
      passMove = move;
      continue;
    }
    if (move.type !== 'play' || !Array.isArray(move.placements) || move.placements.length === 0) continue;
    let ok = true;
    const cleaned = [];
    for (const p of move.placements) {
      if (
        !p ||
        typeof p !== 'object' ||
        !isInt(p.r) ||
        !isInt(p.c) ||
        p.r < 0 ||
        p.r >= SIZE ||
        p.c < 0 ||
        p.c >= SIZE ||
        typeof p.letter !== 'string' ||
        !/^[A-Z]$/.test(p.letter)
      ) {
        ok = false;
        break;
      }
      cleaned.push({ r: p.r, c: p.c, letter: p.letter });
    }
    if (!ok) continue;
    const key = placementsKey(cleaned);
    if (!playByKey.has(key)) playByKey.set(key, move);
  }
  return { playByKey, passMove };
}

function seatName(seat, mySeat) {
  if (mySeat === 0 || mySeat === 1) return seat === mySeat ? 'You' : 'Opponent';
  return SEAT_NAMES[seat === 1 ? 1 : 0];
}

// Per board element: tile keys present on the previous render, so only newly
// appearing staged/draft/committed tiles animate and unrelated re-renders stay
// still. Missing on first render => initial tiles never animate.
const seenTileKeysByBoard = new WeakMap();

function parseRemoteDraft(raw, { turn, mySeat, board, stagedByCell, finished }) {
  const out = { seat: null, byCell: new Map() };
  if (finished || !raw || typeof raw !== 'object') return out;
  const seat = raw.seat === 0 || raw.seat === 1 ? raw.seat : null;
  if (seat === null || seat !== turn || seat === mySeat) return out;
  const placements = Array.isArray(raw.placements) ? raw.placements : [];
  out.seat = seat;
  for (const p of placements) {
    if (!p || typeof p !== 'object') continue;
    if (!isInt(p.r) || !isInt(p.c) || p.r < 0 || p.r >= SIZE || p.c < 0 || p.c >= SIZE) continue;
    if (typeof p.letter !== 'string' || !/^[A-Z]$/.test(p.letter)) continue;
    const key = `${p.r},${p.c}`;
    if (out.byCell.has(key) || stagedByCell.has(key)) continue;
    const existing = board[p.r] && board[p.r][p.c];
    if (existing) continue;
    out.byCell.set(key, { r: p.r, c: p.c, letter: p.letter });
    if (out.byCell.size >= 7) break;
  }
  if (out.byCell.size === 0) out.seat = null;
  return out;
}

function statusInfo(state, mySeat, finished, scores, turn) {
  if (finished) {
    if (state.winner === null || (state.winner !== 0 && state.winner !== 1)) {
      return { text: `Draw ${scores[0]}–${scores[1]}`, tone: 'is-finished' };
    }
    const winner = state.winner;
    const high = scores[winner];
    const low = scores[1 - winner];
    if (mySeat === winner) {
      return { text: `You win ${high}–${low}!`, tone: 'is-finished' };
    }
    if (mySeat === 0 || mySeat === 1) {
      return { text: `Opponent wins ${high}–${low}`, tone: 'is-finished' };
    }
    return { text: `${SEAT_NAMES[winner]} wins ${high}–${low}`, tone: 'is-finished' };
  }
  if (mySeat === null) {
    return { text: `${SEAT_NAMES[turn]} to move · spectating`, tone: 'is-theirs' };
  }
  if (mySeat === turn) return { text: 'Your turn', tone: 'is-yours' };
  return { text: "Opponent's turn", tone: 'is-theirs' };
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-word-duel';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const interactive = Boolean(opts.interactive);
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];

  if (!state || !validBoard(state.board)) {
    const shell = el('div', 'wd-shell is-empty');
    add(shell, el('p', 'wd-empty', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const scores =
    Array.isArray(state.scores) && state.scores.length >= 2
      ? [Number(state.scores[0]) || 0, Number(state.scores[1]) || 0]
      : [0, 0];
  const racks = parseRacks(state);
  const myRack = mySeat !== null ? racks[mySeat] : [];
  const bagCount = Array.isArray(state.bag) ? state.bag.length : 0;
  const passes = Number.isFinite(state.passes) ? Number(state.passes) : 0;
  const moveCount = Number.isFinite(state.moveCount) ? Number(state.moveCount) : 0;

  const canActBase = interactive && !finished && mySeat !== null && turn === mySeat;
  const canStage = canActBase && onSelect !== null;
  const staging = parseSelectedFrom(opts.selectedFrom, myRack, board);
  const stagedByCell = new Map();
  for (const p of staging.placements) stagedByCell.set(`${p.r},${p.c}`, p);
  const draftInfo = parseRemoteDraft(opts.remoteDraft, {
    turn,
    mySeat,
    board,
    stagedByCell,
    finished
  });
  const draftByCell = draftInfo.byCell;
  const draftSeat = draftInfo.seat;
  const stagedTileIds = new Set(staging.placements.map((p) => p.tileId));
  const selectedRackTile =
    staging.tileId !== null ? myRack.find((tile) => tile.id === staging.tileId) || null : null;

  const { playByKey, passMove } = buildLegalMaps(legalMoves);
  const stagedKey = staging.placements.length > 0 ? placementsKey(staging.placements) : null;
  const matchedMove = stagedKey !== null ? playByKey.get(stagedKey) || null : null;
  const preview =
    staging.placements.length > 0 ? previewPlay(state, staging.placements) : null;

  const lastPlacements = new Set();
  if (state.lastMove && state.lastMove.type === 'play' && Array.isArray(state.lastMove.placements)) {
    for (const p of state.lastMove.placements) {
      if (p && isInt(p.r) && isInt(p.c)) lastPlacements.add(`${p.r},${p.c}`);
    }
  }

  const shell = el('div', 'wd-shell');

  // --------------------------------- HUD ---------------------------------
  const hud = el('header', 'wd-hud');

  const top = el('div', 'wd-top');
  const brand = el('div', 'wd-brand');
  add(brand, el('span', 'wd-title', 'Word Duel'));
  if (state.round !== undefined && state.round !== null) {
    add(brand, el('span', 'wd-round', `Round ${state.round}`));
  }
  add(top, brand);

  const status = statusInfo(state, mySeat, finished, scores, turn);
  const statusEl = el('div', `wd-status ${status.tone}`, status.text);
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  add(top, statusEl);

  const metaBits = [`Bag ${bagCount}`, `Moves ${moveCount}`];
  if (passes > 0 && !finished) metaBits.push(`${passes} pass${passes === 1 ? '' : 'es'}`);
  add(top, el('span', 'wd-bag', metaBits.join(' · ')));
  add(hud, top);

  const players = el('div', 'wd-players');
  for (const seat of [0, 1]) {
    const card = el('div', `wd-player seat-${seat}`);
    card.dataset.seat = String(seat);
    if (!finished && turn === seat) card.classList.add('is-active');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    if (mySeat === seat) card.classList.add('is-me');
    add(card, el('span', 'wd-player-name', seatName(seat, mySeat)));
    add(card, el('span', `wd-player-score score-${seat}`, String(scores[seat])));
    const rackCount = racks[seat].length;
    const own = mySeat === seat;
    const rackText = own ? `${rackCount} tile${rackCount === 1 ? '' : 's'}` : `${rackCount} hidden`;
    add(card, el('span', 'wd-player-meta', rackText));
    if (!finished && turn === seat) add(card, el('span', 'wd-player-tag', 'Turn'));
    else if (finished && state.winner === seat) add(card, el('span', 'wd-player-tag', 'Winner'));
    add(players, card);
  }
  add(hud, players);
  add(shell, hud);

  // -------------------------------- Board --------------------------------
  const main = el('main', 'wd-main');
  const boardWrap = el('div', 'wd-boardwrap');
  const boardElInner = el('div', 'wd-board');
  boardElInner.setAttribute('role', 'grid');
  boardElInner.setAttribute('aria-label', '15 by 15 Word Duel board');

  function commitStaging(nextTileId, nextPlacements) {
    if (!onSelect) return;
    onSelect({
      tileId: nextTileId === undefined ? null : nextTileId,
      placements: nextPlacements
    });
  }

  function handleCellClick(r, c) {
    if (!canStage) return;
    const cellKey = `${r},${c}`;
    const staged = stagedByCell.get(cellKey);
    if (staged) {
      commitStaging(
        null,
        staging.placements.filter((p) => !(p.r === r && p.c === c))
      );
      return;
    }
    if (!selectedRackTile) return;
    if (board[r][c]) return;
    if (stagedTileIds.has(selectedRackTile.id)) return;
    const nextPlacements = staging.placements.concat([
      { r, c, letter: selectedRackTile.letter, tileId: selectedRackTile.id }
    ]);
    commitStaging(null, nextPlacements);
  }

  const previousTileKeys = seenTileKeysByBoard.get(boardEl);
  const presentTileKeys = new Set();
  let placeSeq = 0;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cellKey = `${r},${c}`;
      const committed = cellAt(board, r, c);
      const staged = stagedByCell.get(cellKey) || null;
      const draft = draftByCell.get(cellKey) || null;
      const premium = PREMIUMS[r][c];
      const cell = el('button', 'wd-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      if (premium) cell.classList.add(`premium-${premium.toLowerCase()}`);
      if (r === 7 && c === 7) cell.classList.add('is-center');
      const last = lastPlacements.has(cellKey);
      let tileKey = '';
      let placingKind = '';
      if (committed) {
        cell.classList.add('has-tile', `seat-${committed.seat}`);
        if (last) cell.classList.add('is-last');
        tileKey = `committed:${cellKey}:${committed.letter}:${committed.seat}`;
        placingKind = 'committed';
        add(cell, el('span', 'wd-letter', committed.letter));
      } else if (staged) {
        cell.classList.add('is-staged', `seat-${mySeat === 1 ? 1 : 0}`);
        tileKey = `staged:${cellKey}:${staged.letter}`;
        placingKind = 'staged';
        add(cell, el('span', 'wd-letter', staged.letter));
      } else if (draft) {
        cell.classList.add('is-draft', `seat-${draftSeat === 1 ? 1 : 0}`);
        tileKey = `draft:${cellKey}:${draft.letter}:${draftSeat}`;
        placingKind = 'draft';
        add(cell, el('span', 'wd-letter', draft.letter));
      } else if (premium) {
        add(cell, el('span', 'wd-prem', premium));
      }
      if (tileKey) {
        presentTileKeys.add(tileKey);
        if (previousTileKeys !== undefined && !previousTileKeys.has(tileKey)) {
          cell.classList.add('is-placing');
          cell.dataset.placing = placingKind;
          cell.style.setProperty('--wd-place-delay', `${Math.min(placeSeq, 6) * 18}ms`);
          placeSeq += 1;
        }
      }
      if (!committed && !staged && !draft && selectedRackTile) cell.classList.add('is-targetable');
      if (staged) cell.classList.add('is-removable');

      const labelParts = [`Row ${r + 1}, column ${c + 1}`];
      if (committed) {
        labelParts.push(`${committed.letter}, played by ${SEAT_NAMES[committed.seat]}`);
      } else if (staged) {
        labelParts.push(`staged ${staged.letter}, tap to remove`);
      } else if (draft) {
        labelParts.push(
          `tentative ${draft.letter} being placed by ${seatName(draftSeat, mySeat)}`
        );
      } else if (premium) {
        labelParts.push(PREMIUM_NAMES[premium] || premium);
      } else {
        labelParts.push('empty');
      }
      cell.setAttribute('aria-label', labelParts.join(': '));
      const clickable =
        canStage &&
        !finished &&
        (Boolean(staged) || (Boolean(selectedRackTile) && !committed && !draft));
      cell.disabled = !clickable;
      if (clickable) {
        cell.addEventListener('click', () => handleCellClick(r, c));
      }
      add(boardElInner, cell);
    }
  }
  seenTileKeysByBoard.set(boardEl, presentTileKeys);
  add(boardWrap, boardElInner);
  add(main, boardWrap);
  add(shell, main);

  // -------------------------------- Tray ---------------------------------
  const tray = el('section', 'wd-tray');
  tray.setAttribute('aria-label', 'Tile rack and controls');

  const rackHead = el('div', 'wd-rack-head');
  add(rackHead, el('span', 'wd-rack-title', mySeat !== null ? 'Your rack' : 'Racks hidden'));
  if (mySeat !== null) {
    const stagedCount = staging.placements.length;
    add(
      rackHead,
      el(
        'span',
        'wd-rack-hint',
        stagedCount > 0 ? `${stagedCount} staged` : 'Tap a tile, then a square'
      )
    );
  }
  add(tray, rackHead);

  const rackEl = el('div', 'wd-rack');
  if (mySeat !== null) {
    rackEl.setAttribute('role', 'group');
    rackEl.setAttribute('aria-label', 'Your rack');
    for (let slot = 0; slot < 7; slot += 1) {
      const tile = myRack[slot];
      if (!tile) {
        add(rackEl, el('div', 'wd-rack-slot is-empty'));
        continue;
      }
      const isStaged = stagedTileIds.has(tile.id);
      const isSelected = staging.tileId === tile.id;
      const button = el(
        'button',
        `wd-rack-tile${isSelected ? ' is-selected' : ''}${isStaged ? ' is-staged' : ''}`
      );
      button.type = 'button';
      button.dataset.tileId = String(tile.id);
      button.dataset.letter = tile.letter;
      add(button, el('span', 'wd-rack-letter', tile.letter));
      add(button, el('span', 'wd-rack-value', String(letterValue(tile.letter))));
      const value = letterValue(tile.letter);
      button.setAttribute(
        'aria-label',
        `Tile ${tile.letter}, ${value} point${value === 1 ? '' : 's'}${isStaged ? ', staged' : ''}`
      );
      button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      const disabled = !canStage || isStaged;
      button.disabled = disabled;
      if (!disabled) {
        button.addEventListener('click', () => {
          if (staging.tileId === tile.id) {
            commitStaging(null, staging.placements);
          } else {
            commitStaging(tile.id, staging.placements);
          }
        });
      }
      add(rackEl, button);
    }
  } else {
    add(rackEl, el('div', 'wd-rack-hidden', 'Rack tiles are hidden from spectators.'));
  }
  add(tray, rackEl);

  const controls = el('div', 'wd-controls');
  const hasStaging = staging.placements.length > 0 || staging.tileId !== null;
  const canSubmit =
    canActBase && onMove !== null && matchedMove !== null && staging.placements.length > 0;
  const canPass = canActBase && onMove !== null && passMove !== null;

  const undoBtn = el('button', 'wd-btn wd-undo', 'Undo');
  undoBtn.type = 'button';
  undoBtn.disabled = !canStage || !hasStaging;
  if (!undoBtn.disabled) {
    undoBtn.addEventListener('click', () => {
      if (staging.placements.length > 0) {
        commitStaging(null, staging.placements.slice(0, -1));
      } else {
        commitStaging(null, []);
      }
    });
  }

  const clearBtn = el('button', 'wd-btn wd-clear', 'Clear');
  clearBtn.type = 'button';
  clearBtn.disabled = !canStage || !hasStaging;
  if (!clearBtn.disabled) {
    clearBtn.addEventListener('click', () => commitStaging(null, []));
  }

  const playBtn = el(
    'button',
    'wd-btn wd-play',
    canSubmit && preview && preview.valid ? `Play +${preview.score}` : 'Play'
  );
  playBtn.type = 'button';
  playBtn.disabled = !canSubmit;
  if (!playBtn.disabled) {
    playBtn.addEventListener('click', () => {
      if (!canSubmit || !matchedMove) return;
      if (onSelect) onSelect(null);
      if (onMove) onMove(matchedMove);
    });
  }

  const passBtn = el('button', 'wd-btn wd-pass', 'Pass');
  passBtn.type = 'button';
  passBtn.disabled = !canPass;
  if (!passBtn.disabled) {
    passBtn.addEventListener('click', () => {
      if (!canPass || !passMove) return;
      if (onSelect) onSelect(null);
      if (onMove) onMove(passMove);
    });
  }

  add(controls, undoBtn, clearBtn, playBtn, passBtn);
  add(tray, controls);

  // Preview / guidance message.
  let messageText = '';
  let isError = false;
  if (finished) {
    messageText = 'Game finished — no more plays.';
  } else if (mySeat === null) {
    messageText = 'Spectating — racks and controls are hidden.';
  } else if (!canActBase) {
    messageText = turn !== mySeat ? 'Waiting for your opponent…' : 'Not interactive right now.';
  } else if (staging.placements.length === 0 && staging.tileId === null) {
    messageText = 'Tap a rack tile, then an empty board square.';
  } else if (staging.tileId !== null && selectedRackTile) {
    messageText = `Tap an empty square to place ${selectedRackTile.letter}.`;
  } else if (preview && !preview.valid) {
    messageText = preview.error || 'Staged tiles do not form valid words.';
    isError = true;
  } else if (preview && preview.valid && !matchedMove) {
    messageText = 'Not a legal play with your current rack.';
    isError = true;
  } else if (matchedMove && preview) {
    const words = preview.words.length > 0 ? preview.words.join(', ') : 'play';
    messageText = `${words} for +${preview.score}${preview.bingo ? ' (BINGO!)' : ''} — tap Play to submit.`;
  }
  const msg = el('div', `wd-msg${isError ? ' is-error' : ''}`, messageText);
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  add(tray, msg);

  add(shell, tray);
  boardEl.appendChild(shell);
}

export default render;
