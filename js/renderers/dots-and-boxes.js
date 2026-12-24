// Dots and Boxes renderer. DOM-only, rebuilds its UI from state/legalMoves on
// every call. Edges are clickable buttons with generous touch targets; boxes
// show the owner's colour and initial.

function edgeKey(move) {
  return `${move.orientation}:${move.r}:${move.c}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function pct(value) {
  return `${value}%`;
}

export function render(boardEl, options = {}) {
  const { state, interactive = false, legalMoves, mySeat, onMove } = options;
  boardEl.className = 't-board game-dots-and-boxes';
  boardEl.replaceChildren();

  if (!boardEl.ownerDocument) return;

  if (!state || typeof state !== 'object' || !Array.isArray(state.H)) {
    const empty = el('div', 'dab-shell');
    empty.appendChild(el('div', 'dab-empty', 'Waiting for the board…'));
    boardEl.appendChild(empty);
    return;
  }

  const rows = state.rows ?? (Array.isArray(state.boxOwner) ? state.boxOwner.length : 4);
  const cols = state.cols ?? (Array.isArray(state.boxOwner?.[0]) ? state.boxOwner[0].length : 4);
  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const spectator = mySeat === null;
  const canPlay = Boolean(interactive) && playing && !spectator;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];

  const labelFor = (seat) => {
    if (mySeat === 0 || mySeat === 1) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? 'South' : 'Guest';
  };
  const initialFor = (seat) => (seat === 0 ? labelFor(0)[0] : labelFor(1)[0]).toUpperCase();

  const shell = el('div', 'dab-shell');

  // Top bar: scores + turn/status.
  const top = el('div', 'dab-top');
  const scoreRow = el('div', 'dab-scores');
  for (let seat = 0; seat < 2; seat += 1) {
    const card = el('div', `dab-score is-seat-${seat}`);
    if (playing && state.turn === seat) card.classList.add('is-turn');
    card.appendChild(el('span', 'dab-score-chip', initialFor(seat)));
    card.appendChild(el('span', 'dab-score-name', labelFor(seat)));
    card.appendChild(el('span', 'dab-score-value', scores[seat] ?? 0));
    scoreRow.appendChild(card);
  }
  top.appendChild(scoreRow);

  const status = el('div', 'dab-status');
  if (finished) {
    status.classList.add('is-finished');
    if (state.winner === 0 || state.winner === 1) {
      const won = mySeat === state.winner ? 'You win!' : `${labelFor(state.winner)} win${labelFor(state.winner) === 'You' ? '' : 's'}!`;
      status.textContent = won;
    } else {
      status.textContent = 'Draw';
    }
  } else if (canPlay) {
    status.textContent = 'Your turn — draw an edge';
  } else if (spectator) {
    status.textContent = `${labelFor(state.turn)} to move`;
  } else {
    status.textContent = `${labelFor(state.turn)} to move`;
  }
  top.appendChild(status);
  shell.appendChild(top);

  // Main board area.
  const main = el('div', 'dab-main');
  const board = el('div', 'dab-board');
  const grid = el('div', 'dab-grid');
  grid.style.setProperty('--dab-rows', String(rows));
  grid.style.setProperty('--dab-cols', String(cols));

  // Boxes.
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const owner = state.boxOwner?.[r]?.[c];
      const box = el('div', 'dab-box');
      box.style.left = pct((c / cols) * 100);
      box.style.top = pct((r / rows) * 100);
      box.style.width = pct(100 / cols);
      box.style.height = pct(100 / rows);
      if (owner === 0 || owner === 1) {
        box.classList.add('is-owned', `is-seat-${owner}`);
        box.textContent = initialFor(owner);
        box.setAttribute('aria-label', `${labelFor(owner)} box`);
      } else {
        box.setAttribute('aria-hidden', 'true');
      }
      grid.appendChild(box);
    }
  }

  // Map legal moves by edge key and keep the exact legal move objects.
  const legalByKey = new Map();
  if (canPlay && Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object') continue;
      if (move.orientation !== 'h' && move.orientation !== 'v') continue;
      legalByKey.set(edgeKey(move), move);
    }
  }

  const last = state.lastMove;
  const isLast = (orientation, r, c) =>
    Boolean(last && last.orientation === orientation && last.r === r && last.c === c);

  const addEdge = (orientation, r, c, drawn) => {
    const key = edgeKey({ orientation, r, c });
    const legalMove = legalByKey.get(key);
    const enabled = canPlay && !drawn && Boolean(legalMove);
    const btn = el('button', `dab-edge dab-edge-${orientation}`);
    btn.type = 'button';
    if (drawn) btn.classList.add('is-drawn');
    if (enabled) btn.classList.add('is-legal');
    if (isLast(orientation, r, c)) btn.classList.add('is-last');

    btn.style.left = pct(orientation === 'h' ? ((c + 0.5) / cols) * 100 : (c / cols) * 100);
    btn.style.top = pct(orientation === 'h' ? (r / rows) * 100 : ((r + 0.5) / rows) * 100);
    if (orientation === 'h') {
      btn.style.width = pct(100 / cols);
      btn.style.height = pct(42 / rows);
    } else {
      btn.style.width = pct(42 / cols);
      btn.style.height = pct(100 / rows);
    }

    const label =
      orientation === 'h'
        ? `Horizontal edge row ${r + 1}, column ${c + 1}`
        : `Vertical edge row ${r + 1}, column ${c + 1}`;
    btn.setAttribute(
      'aria-label',
      `${label}${drawn ? ' (drawn)' : enabled ? ' (available)' : ''}`
    );
    if (!enabled) btn.disabled = true;
    if (enabled) btn.tabIndex = 0;
    else btn.tabIndex = -1;

    btn.appendChild(el('span', 'dab-line'));

    if (enabled) {
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        if (typeof onMove === 'function') onMove(legalMove);
      });
    }
    grid.appendChild(btn);
  };

  // Horizontal edges: r = 0..rows, c = 0..cols-1.
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      addEdge('h', r, c, Boolean(state.H?.[r]?.[c]));
    }
  }
  // Vertical edges: r = 0..rows-1, c = 0..cols.
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      addEdge('v', r, c, Boolean(state.V?.[r]?.[c]));
    }
  }

  // Dots on top of the edge ends.
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const dot = el('div', 'dab-dot');
      dot.style.left = pct((c / cols) * 100);
      dot.style.top = pct((r / rows) * 100);
      grid.appendChild(dot);
    }
  }

  board.appendChild(grid);
  main.appendChild(board);
  shell.appendChild(main);

  // Footer hint (kept compact so landscape fits).
  const foot = el('div', 'dab-foot');
  const totalBoxes = rows * cols;
  const claimed = scores[0] + scores[1];
  foot.textContent = finished
    ? `${claimed} of ${totalBoxes} boxes claimed`
    : `${claimed} of ${totalBoxes} boxes claimed`;
  shell.appendChild(foot);

  boardEl.appendChild(shell);
}

export default render;
