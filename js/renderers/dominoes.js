// Dominoes renderer — full-stage, rebuilt completely from state/legalMoves on
// every call. Seat 0/1 viewers see their own hand; the opponent is always backs
// plus a count. Spectators see only public information (chain, counts, scores,
// boneyard count) and no controls. All clicks pass exact legal move objects.

import {
  tileId,
  handPips,
  openEnds,
  sortTiles,
  SEAT_NAMES
} from '../games/dominoes.js';

const PIP_POSITIONS = {
  0: [],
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

function setData(node, key, value) {
  if (node.dataset) node.dataset[key] = String(value);
  node.setAttribute(`data-${key}`, String(value));
}

function seatName(seat, mySeat) {
  if (mySeat === seat) return 'You';
  if (mySeat === 0 || mySeat === 1) return 'Opponent';
  return SEAT_NAMES[seat] || `Seat ${seat}`;
}

function tileCountLabel(count) {
  return `${count} tile${count === 1 ? '' : 's'}`;
}

function pipHalf(value) {
  const half = el('span', 'dm-half');
  const grid = el('span', 'dm-pips');
  const active = new Set(PIP_POSITIONS[value] || []);
  for (let i = 0; i < 9; i += 1) {
    grid.append(el('i', active.has(i) ? 'dm-pip' : 'dm-pip is-off'));
  }
  half.append(grid);
  return half;
}

function tileNode(tile, options = {}) {
  const a = Array.isArray(tile) ? tile[0] : 0;
  const b = Array.isArray(tile) ? tile[1] : 0;
  const tag = options.tag || 'div';
  const node = el(tag, 'dm-tile');
  if (options.className) {
    for (const cls of options.className.split(/\s+/)) {
      if (cls) node.classList.add(cls);
    }
  }
  if (a === b) node.classList.add('is-double');
  node.append(pipHalf(a), pipHalf(b));
  if (options.label) node.setAttribute('aria-label', options.label);
  return node;
}

function backNode(extraClass) {
  const back = el('span', `dm-back${extraClass ? ` ${extraClass}` : ''}`);
  back.setAttribute('aria-hidden', 'true');
  back.append(el('i', 'dm-back-gem'));
  return back;
}

function matchSummary(state, mySeat) {
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const winnerText = winner === null ? null : SEAT_NAMES[winner] || `Seat ${winner}`;
  let title;
  let tone = 'neutral';
  if (winner === null) {
    title = 'Match complete';
  } else if (mySeat === winner) {
    title = 'You win the match!';
    tone = 'win';
  } else if (mySeat === 0 || mySeat === 1) {
    title = 'Opponent wins the match';
    tone = 'lose';
  } else {
    title = `${winnerText} wins the match`;
  }
  const detail =
    winner === null
      ? ''
      : `${winnerText} ${scores[winner]} — ${SEAT_NAMES[1 - winner]} ${scores[1 - winner]} (target ${state.target ?? 100})`;
  return { title, detail, tone };
}

function roundSummary(state, mySeat) {
  const result = state.roundResult && typeof state.roundResult === 'object' ? state.roundResult : null;
  if (!result) return { title: 'Deal complete', detail: '', tone: 'neutral' };
  const winner = result.winner === 0 || result.winner === 1 ? result.winner : null;
  const pips = Array.isArray(result.pips) ? result.pips : [0, 0];
  const points = Number.isFinite(Number(result.points)) ? Number(result.points) : 0;

  if (result.reason === 'empty' && winner !== null) {
    let title;
    if (mySeat === winner) title = 'You emptied your hand!';
    else if (mySeat === 0 || mySeat === 1) title = 'Opponent emptied their hand';
    else title = `${SEAT_NAMES[winner]} emptied their hand`;
    return {
      title,
      detail: `+${points} points · ${SEAT_NAMES[1 - winner]} had ${pips[1 - winner]} pips left`,
      tone: mySeat === winner ? 'win' : mySeat === null ? 'neutral' : 'lose'
    };
  }

  if (result.reason === 'blockedTie') {
    return {
      title: 'Blocked — tied pips',
      detail: `Both players have ${pips[0]} pips · no points awarded`,
      tone: 'draw'
    };
  }

  if (winner !== null) {
    let title;
    if (mySeat === winner) title = 'You win the blocked deal';
    else if (mySeat === 0 || mySeat === 1) title = 'Opponent wins the blocked deal';
    else title = `${SEAT_NAMES[winner]} wins the blocked deal`;
    return {
      title,
      detail: `Blocked · ${pips[winner]} vs ${pips[1 - winner]} pips · +${points} points`,
      tone: mySeat === winner ? 'win' : mySeat === null ? 'neutral' : 'lose'
    };
  }

  return { title: 'Deal complete', detail: '', tone: 'neutral' };
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-dominoes';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
  const selectedFrom = typeof opts.selectedFrom === 'string' ? opts.selectedFrom : null;

  if (!state || !Array.isArray(state.hands) || state.hands.length < 2) {
    const shell = el('div', 'dm-shell is-empty');
    shell.append(el('p', 'dm-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const hands = [
    Array.isArray(state.hands[0]) ? state.hands[0] : [],
    Array.isArray(state.hands[1]) ? state.hands[1] : []
  ];
  const boneyard = Array.isArray(state.boneyard) ? state.boneyard : [];
  const rawChain = Array.isArray(state.chain) ? state.chain : [];
  const chain = rawChain.filter(
    (t) => Array.isArray(t) && t.length === 2 && Number.isInteger(t[0]) && Number.isInteger(t[1])
  );
  const finished = state.status === 'finished' || state.phase === 'finished';
  const roundEnd = !finished && state.phase === 'roundEnd';
  const phase = finished ? 'finished' : roundEnd ? 'roundEnd' : 'playing';
  const turn = state.turn === 1 ? 1 : 0;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const target = Number.isFinite(Number(state.target)) ? Number(state.target) : 100;
  const roundNumber =
    Number.isFinite(Number(state.round)) ? Number(state.round) : Number(state.dealNumber) || 1;
  const ends = chain.length > 0 ? openEnds(state) : { left: null, right: null, empty: true };

  const viewerTurn =
    mySeat !== null &&
    !finished &&
    state.status === 'playing' &&
    turn === mySeat &&
    interactive &&
    onMove !== null;

  const playMoves = legalMoves.filter(
    (m) => m && typeof m === 'object' && m.type === 'play'
  );
  const drawMove =
    legalMoves.find((m) => m && typeof m === 'object' && m.type === 'draw') || null;
  const passMove =
    legalMoves.find((m) => m && typeof m === 'object' && m.type === 'pass') || null;
  const nextDealMove =
    legalMoves.find((m) => m && typeof m === 'object' && m.type === 'nextDeal') || null;

  const movesByTile = new Map();
  if (viewerTurn) {
    for (const move of playMoves) {
      let id;
      try {
        id = tileId(move.tile);
      } catch {
        continue;
      }
      if (!movesByTile.has(id)) movesByTile.set(id, []);
      movesByTile.get(id).push(move);
    }
  }

  const shell = el('div', 'dm-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 'dm-head');
  const titleWrap = el('div', 'dm-title-wrap');
  titleWrap.append(el('h2', 'dm-title', 'Dominoes'));
  titleWrap.append(el('span', 'dm-round', `Deal ${roundNumber} · to ${target}`));
  head.append(titleWrap);

  const scoresEl = el('div', 'dm-scores');
  for (const seat of [0, 1]) {
    const chip = el('div', `dm-score dm-score-${seat}`);
    if (mySeat === seat) chip.classList.add('is-me');
    if (!finished && phase === 'playing' && turn === seat) chip.classList.add('is-turn');
    if (finished && state.winner === seat) chip.classList.add('is-winner');
    chip.append(el('span', 'dm-score-name', seatName(seat, mySeat)));
    const val = Number.isFinite(Number(scores[seat])) ? Number(scores[seat]) : 0;
    chip.append(el('span', 'dm-score-val', String(val)));
    scoresEl.append(chip);
  }
  head.append(scoresEl);

  let statusText;
  let statusTone = 'idle';
  if (finished) {
    const summary = matchSummary(state, mySeat);
    statusText = summary.title;
    statusTone = summary.tone === 'win' ? 'win' : summary.tone === 'lose' ? 'lose' : 'idle';
  } else if (roundEnd) {
    statusText = 'Deal complete';
    statusTone = 'idle';
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]}'s turn`;
  } else if (turn === mySeat) {
    statusText = viewerTurn ? 'Your turn' : 'Your turn · waiting';
    statusTone = viewerTurn ? 'you' : 'idle';
  } else {
    statusText = "Opponent's turn";
  }
  const status = el('div', `dm-status is-${statusTone}`, statusText);
  status.setAttribute('role', 'status');
  head.append(status);
  shell.append(head);

  // ------------------------------- Table ---------------------------------
  const table = el('div', 'dm-table');

  // Opponent / spectator public hand summaries (never reveal hidden tiles).
  const oppZone = el('div', 'dm-opponent');
  if (mySeat === null) {
    for (const seat of [0, 1]) {
      const row = el('div', 'dm-public-hand');
      setData(row, 'role', 'public-hand');
      setData(row, 'seat', seat);
      row.append(
        el('span', 'dm-public-name', `${SEAT_NAMES[seat]} · ${tileCountLabel(hands[seat].length)}`)
      );
      const backs = el('span', 'dm-back-row');
      const shown = Math.min(hands[seat].length, 6);
      for (let i = 0; i < shown; i += 1) backs.append(backNode('dm-back-sm'));
      row.append(backs);
      oppZone.append(row);
    }
  } else {
    const oppSeat = 1 - mySeat;
    const row = el('div', 'dm-public-hand');
    setData(row, 'role', 'opponent-zone');
    const name = el(
      'span',
      'dm-public-name',
      `Opponent (${SEAT_NAMES[oppSeat]}) · ${tileCountLabel(hands[oppSeat].length)}`
    );
    row.append(name);
    const backs = el('span', 'dm-back-row');
    const shown = Math.min(hands[oppSeat].length, 7);
    for (let i = 0; i < shown; i += 1) backs.append(backNode('dm-back-sm'));
    row.append(backs);
    oppZone.append(row);
  }
  const boneyardChip = el('div', 'dm-boneyard');
  setData(boneyardChip, 'role', 'boneyard');
  boneyardChip.append(el('span', 'dm-public-name', `Boneyard · ${boneyard.length}`));
  if (boneyard.length > 0) {
    const stack = el('span', 'dm-boneyard-stack');
    stack.append(backNode('dm-back-xs'), backNode('dm-back-xs'));
    boneyardChip.append(stack);
  } else {
    boneyardChip.append(el('span', 'dm-boneyard-stack is-empty'));
  }
  oppZone.append(boneyardChip);
  table.append(oppZone);

  // Chain + open ends.
  const boardWrap = el('div', 'dm-board-wrap');
  const endsRow = el('div', 'dm-open-ends');
  if (chain.length > 0) {
    const leftBadge = el('span', 'dm-end-badge is-left');
    leftBadge.append(el('span', 'dm-end-label', 'Left end'), el('span', 'dm-end-val', String(ends.left)));
    const rightBadge = el('span', 'dm-end-badge is-right');
    rightBadge.append(el('span', 'dm-end-label', 'Right end'), el('span', 'dm-end-val', String(ends.right)));
    endsRow.append(leftBadge, rightBadge);
  } else {
    endsRow.append(el('span', 'dm-end-hint', 'Open board · first tile starts the chain'));
  }
  boardWrap.append(endsRow);

  const chainEl = el('div', 'dm-chain');
  chainEl.setAttribute('role', 'list');
  chainEl.setAttribute('aria-label', 'Domino chain');
  if (chain.length === 0) {
    chainEl.append(el('p', 'dm-empty-chain', 'Chain is empty — play any tile to start.'));
  } else {
    chain.forEach((tile, index) => {
      const classes = ['dm-chain-tile'];
      if (index === 0) classes.push('is-left-end');
      if (index === chain.length - 1) classes.push('is-right-end');
      const node = tileNode(tile, {
        className: classes.join(' '),
        label: `Chain tile ${tile[0]}-${tile[1]}`
      });
      setData(node, 'role', 'chain-tile');
      setData(node, 'tile', `${tile[0]}-${tile[1]}`);
      chainEl.append(node);
    });
  }
  boardWrap.append(chainEl);
  table.append(boardWrap);

  // Result banner (finished match or completed deal).
  if (finished || roundEnd) {
    const summary = finished ? matchSummary(state, mySeat) : roundSummary(state, mySeat);
    const banner = el('div', `dm-banner is-${summary.tone || 'neutral'}`);
    setData(banner, 'role', 'result-banner');
    banner.append(el('strong', 'dm-banner-title', summary.title));
    if (summary.detail) banner.append(el('span', 'dm-banner-detail', summary.detail));
    table.append(banner);
  }

  // Controls: hint + side choice + draw/pass/next-deal buttons.
  const controls = el('div', 'dm-controls');
  let hint = '';
  if (finished) {
    hint = '';
  } else if (roundEnd) {
    hint =
      mySeat === null
        ? 'Spectating · deal complete'
        : turn === mySeat
          ? 'Click Next deal to continue.'
          : 'Waiting for opponent to start the next deal…';
  } else if (mySeat === null) {
    hint = 'Spectating · both hands hidden';
  } else if (!viewerTurn) {
    hint = 'Waiting for opponent…';
  } else {
    const hasPlay = movesByTile.size > 0;
    if (hasPlay) {
      hint = 'Play a highlighted tile.';
    } else if (drawMove) {
      hint = 'No playable tile — draw from the boneyard.';
    } else if (passMove) {
      hint = 'No playable tile — pass.';
    } else {
      hint = 'Waiting…';
    }
  }

  if (mySeat !== null && viewerTurn && phase === 'playing' && selectedFrom) {
    const selectedMoves = movesByTile.get(selectedFrom) || [];
    const sides = new Set(selectedMoves.map((m) => m.side));
    if (selectedMoves.length > 1 && sides.size > 1) {
      const chooser = el('div', 'dm-side-choice');
      setData(chooser, 'role', 'side-choice');
      chooser.append(el('span', 'dm-side-label', `Place ${selectedFrom} on:`));
      const ordered = selectedMoves
        .slice()
        .sort((a, b) => (a.side === 'left' ? -1 : 1) - (b.side === 'left' ? -1 : 1));
      for (const move of ordered) {
        const endValue = move.side === 'left' ? ends.left : ends.right;
        const btn = el(
          'button',
          `dm-btn dm-side-btn is-${move.side}`,
          `${move.side === 'left' ? 'Left' : 'Right'} (${endValue})`
        );
        btn.type = 'button';
        setData(btn, 'side', move.side);
        btn.addEventListener('click', () => {
          if (onMove) onMove(move);
        });
        chooser.append(btn);
      }
      if (onSelect) {
        const cancel = el('button', 'dm-btn dm-btn-cancel', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', () => onSelect(null));
        chooser.append(cancel);
      }
      controls.append(chooser);
    }
  }

  const actionRow = el('div', 'dm-action-row');
  let hasActionButtons = false;
  if (mySeat !== null && phase === 'playing') {
    hasActionButtons = true;
    const drawBtn = el(
      'button',
      'dm-btn dm-btn-draw',
      boneyard.length > 0 ? `Draw (${boneyard.length})` : 'Draw'
    );
    drawBtn.type = 'button';
    const canDraw = viewerTurn && Boolean(drawMove);
    drawBtn.disabled = !canDraw;
    if (canDraw) {
      drawBtn.classList.add('is-available');
      drawBtn.addEventListener('click', () => {
        if (onMove && drawMove) onMove(drawMove);
      });
    }
    actionRow.append(drawBtn);

    const passBtn = el('button', 'dm-btn dm-btn-pass', 'Pass');
    passBtn.type = 'button';
    const canPass = viewerTurn && Boolean(passMove);
    passBtn.disabled = !canPass;
    if (canPass) {
      passBtn.classList.add('is-available');
      passBtn.addEventListener('click', () => {
        if (onMove && passMove) onMove(passMove);
      });
    }
    actionRow.append(passBtn);
  } else if (mySeat !== null && roundEnd) {
    hasActionButtons = true;
    const nextBtn = el('button', 'dm-btn dm-btn-next', 'Next deal');
    nextBtn.type = 'button';
    const canNext = viewerTurn && Boolean(nextDealMove);
    nextBtn.disabled = !canNext;
    if (canNext) {
      nextBtn.classList.add('is-available');
      nextBtn.addEventListener('click', () => {
        if (onMove && nextDealMove) onMove(nextDealMove);
      });
    }
    actionRow.append(nextBtn);
  }

  const hintEl = el('p', 'dm-hint', hint);
  if (hasActionButtons) controls.append(actionRow);
  if (hint) controls.append(hintEl);
  table.append(controls);

  // Viewer hand or spectator public-only note.
  const handZone = el('div', 'dm-hand-zone');
  if (mySeat === null) {
    const headEl = el('div', 'dm-hand-head');
    headEl.append(el('span', 'dm-hand-name', 'Spectating'));
    headEl.append(el('span', 'dm-hand-meta', 'Public chain, counts and scores only'));
    handZone.append(headEl);
    handZone.append(el('p', 'dm-spectator-note', 'Both players’ hands are hidden from spectators.'));
  } else {
    const hand = sortTiles(hands[mySeat]);
    const headEl = el('div', 'dm-hand-head');
    headEl.append(el('span', 'dm-hand-name', 'Your hand'));
    headEl.append(
      el(
        'span',
        'dm-hand-meta',
        `${tileCountLabel(hand.length)} · ${handPips(hand)} pips`
      )
    );
    handZone.append(headEl);

    const handEl = el('div', 'dm-hand');
    if (hand.length > 7) handEl.classList.add('is-many');
    if (hand.length > 14) handEl.classList.add('is-crowded');
    if (hand.length === 0) handEl.append(el('span', 'dm-empty-hand', 'No tiles left'));
    for (const tile of hand) {
      const id = tileId(tile);
      const tileMoves = viewerTurn ? movesByTile.get(id) || [] : [];
      const canClick = viewerTurn && tileMoves.length > 0;
      const label = `Tile ${tile[0]}-${tile[1]}${tile[0] === tile[1] ? ' double' : ''}${
        canClick ? ' — playable' : ''
      }`;
      const button = tileNode(tile, {
        tag: 'button',
        className: 'dm-hand-tile',
        label
      });
      button.type = 'button';
      setData(button, 'role', 'viewer-tile');
      setData(button, 'tile', id);
      if (selectedFrom === id) button.classList.add('is-selected');
      if (canClick) {
        button.classList.add('is-playable');
        button.disabled = false;
        button.addEventListener('click', () => {
          if (!viewerTurn) return;
          const moves = movesByTile.get(id) || [];
          if (moves.length === 0) return;
          const sides = new Set(moves.map((m) => m.side));
          if (moves.length > 1 && sides.size > 1) {
            if (selectedFrom === id) {
              if (onSelect) onSelect(null);
            } else if (onSelect) {
              onSelect(id);
            } else if (onMove) {
              onMove(moves[0]);
            }
          } else if (onMove) {
            onMove(moves[0]);
          }
        });
      } else {
        button.disabled = true;
      }
      handEl.append(button);
    }
    handZone.append(handEl);
  }
  table.append(handZone);

  shell.append(table);
  boardEl.append(shell);
}

export default render;
