// Word Hunt renderer — full-stage 4x4 letter grid, scores, found words and a
// typed word entry form. Rebuilt completely from state/legalMoves each render.

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function scoreText(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : '0';
}

function gridRows(grid) {
  if (!Array.isArray(grid)) return [];
  if (grid.length === 16 && !Array.isArray(grid[0])) {
    const rows = [];
    for (let r = 0; r < 4; r += 1) rows.push(grid.slice(r * 4, r * 4 + 4));
    return rows;
  }
  return grid.slice(0, 4).map((row) => (Array.isArray(row) ? row.slice(0, 4) : []));
}

function seatName(seat, mySeat) {
  if (mySeat === 0 || mySeat === 1) {
    return seat === mySeat ? 'You' : 'Opponent';
  }
  return seat === 0 ? 'South' : 'North';
}

function statusText(state, mySeat, canPlay, movesLeft) {
  if (state.status === 'finished') {
    const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
    const a = scores[0] || 0;
    const b = scores[1] || 0;
    if (state.winner === null || state.winner === undefined) {
      return `Draw ${a}–${b}`;
    }
    const winner = state.winner;
    const high = scores[winner] || 0;
    const low = scores[1 - winner] || 0;
    if (mySeat === winner) return `You win ${high}–${low}`;
    if (mySeat === 0 || mySeat === 1) return `Opponent wins ${high}–${low}`;
    return `${seatName(winner, null)} wins ${high}–${low}`;
  }
  if (mySeat === null) {
    return `${seatName(state.turn, null)} to move · watching`;
  }
  if (state.turn === mySeat) {
    return canPlay ? `Your turn · ${movesLeft} left` : 'Your turn';
  }
  return `Opponent · ${movesLeft} left`;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-word-hunt';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : {};
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const found = Array.isArray(state.found) ? state.found : [];
  const turn = state.turn === 1 ? 1 : 0;
  const playing = state.status !== 'finished';
  const moveCount = Number.isFinite(Number(state.moveCount)) ? Number(state.moveCount) : found.length;
  const movesLeft =
    state.movesLeft !== undefined && Number.isFinite(Number(state.movesLeft))
      ? Number(state.movesLeft)
      : Math.max(0, 24 - moveCount);
  const canPlay =
    Boolean(opts.interactive) &&
    mySeat !== null &&
    playing &&
    turn === mySeat &&
    legalMoves.length > 0;

  const stage = h('div', 'wh-stage');

  // ---- Header ----
  const head = h('header', 'wh-head');
  const brand = h('div', 'wh-brand');
  brand.append(h('span', 'wh-title', 'Word Hunt'));
  if (state.round !== undefined && state.round !== null) {
    brand.append(h('span', 'wh-round', `Round ${state.round}`));
  }
  head.append(brand);
  const status = h('div', 'wh-status', statusText(state, mySeat, canPlay, movesLeft));
  status.classList.add(
    state.status === 'finished' ? 'is-finished' : turn === mySeat ? 'is-yours' : 'is-theirs'
  );
  status.setAttribute('role', 'status');
  head.append(status);
  stage.append(head);

  // ---- Main: grid + side panel ----
  const main = h('div', 'wh-main');

  const boardWrap = h('div', 'wh-boardwrap');
  const gridEl = h('div', 'wh-grid');
  gridEl.setAttribute('role', 'grid');
  gridEl.setAttribute('aria-label', '4 by 4 letter grid');
  const rows = gridRows(state.grid);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const raw = rows[r] && rows[r][c] !== undefined && rows[r][c] !== null ? rows[r][c] : '';
      const letter = String(raw).toUpperCase().slice(0, 1);
      const tile = h('div', 'wh-tile', letter);
      if ('AEIOU'.includes(letter)) tile.classList.add('wh-tile-vowel');
      tile.setAttribute('role', 'gridcell');
      tile.setAttribute('aria-label', `Row ${r + 1} column ${c + 1}: ${letter || 'empty'}`);
      tile.dataset.row = String(r);
      tile.dataset.col = String(c);
      gridEl.append(tile);
    }
  }
  boardWrap.append(gridEl);
  main.append(boardWrap);

  const side = h('aside', 'wh-side');

  const scoreRow = h('div', 'wh-scores');
  for (const seat of [0, 1]) {
    const card = h('div', `wh-score-card wh-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-active');
    if (!playing && state.winner === seat) card.classList.add('is-winner');
    const name = h('span', 'wh-score-name', seatName(seat, mySeat));
    const value = h('span', 'wh-score-value', scoreText(scores[seat]));
    card.append(name, value);
    if (playing && turn === seat) {
      card.append(h('span', 'wh-score-turn', 'Turn'));
    } else if (!playing && state.winner === seat) {
      card.append(h('span', 'wh-score-turn', 'Winner'));
    }
    scoreRow.append(card);
  }
  side.append(scoreRow);

  const foundHead = h('div', 'wh-found-head');
  foundHead.append(h('span', 'wh-found-title', 'Found words'));
  foundHead.append(h('span', 'wh-found-count', `${found.length} / ${moveCount + movesLeft}`));
  side.append(foundHead);

  const foundList = h('div', 'wh-found-list');
  foundList.setAttribute('role', 'list');
  foundList.setAttribute('aria-label', 'Found words');
  if (found.length === 0) {
    foundList.append(h('div', 'wh-found-empty', 'No words found yet.'));
  } else {
    for (let i = found.length - 1; i >= 0; i -= 1) {
      const entry = found[i] && typeof found[i] === 'object' ? found[i] : {};
      const word = typeof entry.word === 'string' ? entry.word : '';
      const points = entry.points !== undefined ? entry.points : 0;
      const owner = entry.seat === 1 ? 1 : 0;
      const item = h('div', `wh-found-item wh-seat-${owner}`);
      item.setAttribute('role', 'listitem');
      item.append(h('span', 'wh-found-word', word));
      item.append(h('span', 'wh-found-pts', `+${points}`));
      foundList.append(item);
    }
  }
  side.append(foundList);
  main.append(side);
  stage.append(main);

  // ---- Entry form ----
  const form = h('form', 'wh-form');
  form.setAttribute('novalidate', '');
  const inputRow = h('div', 'wh-inputrow');
  const input = h('input', 'wh-input');
  input.type = 'text';
  input.maxLength = 8;
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.setAttribute('enterkeyhint', 'send');
  input.setAttribute('aria-label', 'Enter a word');
  input.disabled = !canPlay;
  if (canPlay) {
    input.placeholder = 'Type a word…';
  } else if (!playing) {
    input.placeholder = 'Game finished';
  } else if (mySeat === null) {
    input.placeholder = 'Spectating';
  } else if (turn !== mySeat) {
    input.placeholder = "Opponent's turn";
  } else if (legalMoves.length === 0) {
    input.placeholder = 'No words remain';
  } else {
    input.placeholder = 'Not your turn';
  }
  const button = h('button', 'wh-submit', 'Find');
  button.type = 'button';
  button.disabled = !canPlay;
  inputRow.append(input, button);
  form.append(inputRow);

  const message = h('div', 'wh-msg', '');
  message.setAttribute('aria-live', 'polite');
  message.setAttribute('role', 'status');
  if (canPlay) {
    message.textContent = 'Find a dictionary word on the board.';
  } else if (!playing) {
    message.textContent = 'Round complete.';
  } else if (mySeat === null) {
    message.textContent = 'Spectators cannot enter words.';
  } else if (turn !== mySeat) {
    message.textContent = 'Waiting for the other player.';
  } else {
    message.textContent = '';
  }
  form.append(message);
  stage.append(form);

  function setMessage(text, isError) {
    message.textContent = text;
    message.classList.toggle('is-error', Boolean(isError));
  }

  function submit() {
    if (!canPlay) return;
    const word = String(input.value || '')
      .trim()
      .toUpperCase();
    if (!word) {
      setMessage('Type a word first.', true);
      input.focus();
      return;
    }
    if (!/^[A-Z]{3,8}$/.test(word)) {
      setMessage('Words are 3 to 8 letters.', true);
      input.focus();
      return;
    }
    const move = legalMoves.find(
      (candidate) =>
        candidate &&
        candidate.type === 'word' &&
        typeof candidate.word === 'string' &&
        candidate.word.toUpperCase() === word
    );
    if (!move) {
      const already = found.some(
        (entry) => entry && typeof entry.word === 'string' && entry.word.toUpperCase() === word
      );
      setMessage(
        already
          ? `“${word}” was already found.`
          : `“${word}” is not a word on this board.`,
        true
      );
      input.focus();
      return;
    }
    setMessage('', false);
    input.value = '';
    if (typeof opts.onMove === 'function') opts.onMove(move);
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  });
  button.addEventListener('click', (event) => {
    event.preventDefault();
    submit();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  boardEl.append(stage);
}

export default render;
