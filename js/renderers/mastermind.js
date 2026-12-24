// Mastermind renderer — responsive full-stage solo board with guess history,
// feedback pegs, a color-palette code builder and a secret panel that stays
// hidden until the game is finished. DOM-only; rebuilt from state/legalMoves/
// selectedFrom on every render (draft guess lives in selectedFrom via onSelect).
//
// Solo table conventions: mySeat === 0 is the player; mySeat === null (or any
// other value) is a spectator. Spectators get history/status only and no
// builder; nobody sees the secret pegs until state.status === 'finished'.

const DEFAULT_PEGS = 4;
const DEFAULT_COLORS = 6;
const DEFAULT_MAX_GUESSES = 10;
const COLOR_NAMES = ['Coral', 'Gold', 'Teal', 'Azure', 'Violet', 'Ivory'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function colorName(color) {
  return COLOR_NAMES[color] || `Color ${color + 1}`;
}

function normalizeDraft(selectedFrom, pegs, colors) {
  if (!Array.isArray(selectedFrom)) return [];
  const draft = [];
  for (const value of selectedFrom) {
    if (draft.length >= pegs) break;
    if (isInt(value) && value >= 0 && value < colors) draft.push(value);
  }
  return draft;
}

function validGuessList(value, pegs, colors) {
  if (!Array.isArray(value) || value.length !== pegs) return null;
  const out = [];
  for (const color of value) {
    if (!isInt(color) || color < 0 || color >= colors) return null;
    out.push(color);
  }
  return out;
}

function findLegalGuess(legalMoves, draft, pegs) {
  if (!Array.isArray(legalMoves) || draft.length !== pegs) return null;
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object' || !Array.isArray(move.guess)) continue;
    if (move.guess.length !== pegs) continue;
    let same = true;
    for (let i = 0; i < pegs; i += 1) {
      if (move.guess[i] !== draft[i]) {
        same = false;
        break;
      }
    }
    if (same) return move;
  }
  return null;
}

function makePeg(color, extraClass = '') {
  const classes = ['mm-peg', `mm-color-${color}`];
  if (extraClass) classes.push(extraClass);
  const peg = el('span', classes.join(' '));
  peg.setAttribute('aria-hidden', 'true');
  return peg;
}

function guessLabel(guess) {
  return guess.map((c) => colorName(c)).join(', ');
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
  } = options || {};

  boardEl.className = 't-board game-mastermind';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'mm-shell is-empty');
    const empty = el('div', 'mm-empty');
    empty.appendChild(el('span', 'mm-empty-mark', '••••'));
    empty.appendChild(el('p', 'mm-empty-title', 'Waiting for the game to start…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const pegs = isInt(state.pegs) && state.pegs > 0 && state.pegs <= 8 ? state.pegs : DEFAULT_PEGS;
  const colors =
    isInt(state.colors) && state.colors > 0 && state.colors <= 12
      ? state.colors
      : DEFAULT_COLORS;
  const maxGuesses =
    isInt(state.maxGuesses) && state.maxGuesses > 0 ? state.maxGuesses : DEFAULT_MAX_GUESSES;
  const finished = state.status === 'finished';
  const won = finished && (state.winner === 0 || state.result === 'won');
  const lost = finished && !won;
  const isPlayer = mySeat === 0;
  const isSpectator = !isPlayer;
  const history = Array.isArray(state.guesses) ? state.guesses : [];
  const guessesUsed = history.length;
  const remaining = Math.max(0, maxGuesses - guessesUsed);
  const draft = normalizeDraft(selectedFrom, pegs, colors);
  const controlsEnabled = Boolean(interactive && isPlayer && !finished);
  const canEditDraft = Boolean(controlsEnabled && typeof onSelect === 'function');
  const selectedMove = draft.length === pegs ? findLegalGuess(legalMoves, draft, pegs) : null;
  const canSubmit = Boolean(
    controlsEnabled && draft.length === pegs && selectedMove && typeof onMove === 'function'
  );

  const shell = el('div', 'mm-shell');

  // --------------------------------- Header --------------------------------
  const head = el('header', 'mm-head');
  const brand = el('div', 'mm-brand');
  const brandDots = el('span', 'mm-brand-dots');
  brandDots.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < pegs; i += 1) {
    brandDots.appendChild(el('span', `mm-brand-dot mm-brand-dot-${i % 4}`));
  }
  brand.appendChild(brandDots);
  brand.appendChild(el('h2', 'mm-title', 'Mastermind'));
  head.appendChild(brand);

  const meta = el('div', 'mm-meta');
  meta.appendChild(el('span', 'mm-round', `Round ${state.round ?? 1}`));
  meta.appendChild(el('span', 'mm-meta-sep', '·'));
  meta.appendChild(
    el(
      'span',
      'mm-counter',
      finished ? `${Math.min(guessesUsed, maxGuesses)} / ${maxGuesses} guesses` : `Guess ${Math.min(guessesUsed + 1, maxGuesses)} of ${maxGuesses}`
    )
  );
  head.appendChild(meta);

  let statusText;
  let statusClass = 'mm-status';
  if (finished) {
    statusText = won ? 'Code cracked!' : 'Out of guesses';
    statusClass += won ? ' is-won' : ' is-lost';
  } else if (isSpectator) {
    statusText = 'Spectating';
  } else if (interactive) {
    statusText = 'Your turn';
    statusClass += ' is-yours';
  } else {
    statusText = 'Waiting…';
  }
  const status = el('div', statusClass, statusText);
  status.setAttribute('role', 'status');
  head.appendChild(status);
  shell.appendChild(head);

  // ---------------------------------- Main ---------------------------------
  const main = el('div', 'mm-main');

  // History panel
  const historyPanel = el('section', 'mm-history-panel');
  historyPanel.setAttribute('aria-label', 'Guess history');
  const historyHead = el('div', 'mm-history-head');
  historyHead.appendChild(el('span', 'mm-panel-title', 'Guess history'));
  historyHead.appendChild(
    el(
      'span',
      'mm-remaining',
      finished
        ? `${guessesUsed} guess${guessesUsed === 1 ? '' : 'es'} used`
        : `${remaining} guess${remaining === 1 ? '' : 'es'} left`
    )
  );
  historyPanel.appendChild(historyHead);

  const list = el('ol', 'mm-history-list');
  if (history.length === 0) {
    const empty = el('li', 'mm-history-empty');
    const sample = el('div', 'mm-empty-pegs');
    sample.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < pegs; i += 1) {
      sample.appendChild(el('span', `mm-fb-slot mm-slot-demo-${i}`));
    }
    empty.appendChild(sample);
    empty.appendChild(el('p', 'mm-empty-main', 'No guesses yet.'));
    empty.appendChild(
      el(
        'p',
        'mm-empty-sub',
        isPlayer
          ? `Crack the hidden ${pegs}-color code in ${maxGuesses} tries.`
          : 'The codebreaker has not guessed yet.'
      )
    );
    list.appendChild(empty);
  } else {
    history.forEach((row, index) => {
      const guess = validGuessList(row?.guess, pegs, colors);
      const isLatest = index === history.length - 1;
      const item = el('li', `mm-history-row${isLatest ? ' is-latest' : ''}`);
      item.dataset.attempt = String(index + 1);
      if (isLatest && finished && won) item.classList.add('is-winning-row');

      const attempt = el('span', 'mm-attempt', String(index + 1));
      attempt.setAttribute('aria-label', `Guess ${index + 1}`);
      item.appendChild(attempt);

      const guessWrap = el('span', 'mm-guess');
      if (guess) {
        guessWrap.setAttribute('aria-label', `Guess: ${guessLabel(guess)}`);
        for (const color of guess) {
          guessWrap.appendChild(makePeg(color));
        }
      } else {
        guessWrap.setAttribute('aria-label', 'Guess: invalid');
        for (let i = 0; i < pegs; i += 1) guessWrap.appendChild(el('span', 'mm-peg is-unknown'));
      }
      item.appendChild(guessWrap);

      const exact = isInt(row?.exact) && row.exact > 0 ? Math.min(row.exact, pegs) : 0;
      const misplaced =
        isInt(row?.misplaced) && row.misplaced > 0 ? Math.min(row.misplaced, pegs - exact) : 0;

      const feedback = el('span', 'mm-feedback');
      feedback.setAttribute(
        'aria-label',
        `${exact} exact, ${misplaced} misplaced`
      );
      for (let i = 0; i < pegs; i += 1) {
        let kind = 'is-empty';
        if (i < exact) kind = 'is-exact';
        else if (i < exact + misplaced) kind = 'is-misplaced';
        feedback.appendChild(el('span', `mm-fb ${kind}`));
      }
      item.appendChild(feedback);

      const counts = el('span', 'mm-fb-counts');
      counts.setAttribute('aria-hidden', 'true');
      counts.appendChild(el('span', 'mm-count-exact', `${exact}●`));
      counts.appendChild(el('span', 'mm-count-misplaced', `${misplaced}○`));
      item.appendChild(counts);

      list.appendChild(item);
    });
  }
  historyPanel.appendChild(list);
  main.appendChild(historyPanel);

  // Side panel: secret card + legend + stats
  const side = el('aside', 'mm-side');

  const secretCard = el('div', `mm-secret-card${finished ? ' is-revealed' : ' is-hidden'}`);
  secretCard.appendChild(el('div', 'mm-label', 'Secret code'));
  const secretPegs = el('div', 'mm-secret-pegs');
  if (finished) {
    const secret = validGuessList(state.secret, pegs, colors);
    if (secret) {
      secretPegs.setAttribute('aria-label', `Secret code: ${guessLabel(secret)}`);
      for (const color of secret) {
        secretPegs.appendChild(makePeg(color, 'is-revealed-peg'));
      }
    } else {
      secretPegs.setAttribute('aria-label', 'Secret code unavailable');
      for (let i = 0; i < pegs; i += 1) {
        secretPegs.appendChild(el('span', 'mm-peg is-unknown'));
      }
    }
    secretCard.appendChild(secretPegs);
    secretCard.appendChild(
      el('div', 'mm-secret-note', won ? 'Code revealed — solved!' : 'Code revealed')
    );
  } else {
    // Never place secret values (or their count/order) in the DOM while playing.
    secretPegs.setAttribute('aria-label', 'Secret code hidden');
    for (let i = 0; i < pegs; i += 1) {
      const hidden = el('span', 'mm-peg is-secret-hidden');
      hidden.setAttribute('aria-hidden', 'true');
      hidden.appendChild(el('span', 'mm-secret-mark', '?'));
      secretPegs.appendChild(hidden);
    }
    secretCard.appendChild(secretPegs);
    secretCard.appendChild(el('div', 'mm-secret-note', 'Hidden until the game ends'));
  }
  side.appendChild(secretCard);

  const stats = el('div', 'mm-stats');
  const leftStat = el('div', 'mm-stat');
  leftStat.appendChild(el('span', 'mm-stat-value', String(finished ? 0 : remaining)));
  leftStat.appendChild(el('span', 'mm-stat-label', finished ? 'left' : 'guesses left'));
  stats.appendChild(leftStat);
  const usedStat = el('div', 'mm-stat');
  usedStat.appendChild(el('span', 'mm-stat-value', `${Math.min(guessesUsed, maxGuesses)}/${maxGuesses}`));
  usedStat.appendChild(el('span', 'mm-stat-label', 'tries'));
  stats.appendChild(usedStat);
  side.appendChild(stats);

  const legend = el('div', 'mm-legend');
  legend.setAttribute('aria-label', 'Feedback legend');
  const legendRows = [
    ['is-exact', 'Exact spot'],
    ['is-misplaced', 'Wrong spot']
  ];
  for (const [kind, label] of legendRows) {
    const row = el('div', 'mm-legend-row');
    row.appendChild(el('span', `mm-fb ${kind}`));
    row.appendChild(el('span', 'mm-legend-text', label));
    legend.appendChild(row);
  }
  side.appendChild(legend);

  main.appendChild(side);
  shell.appendChild(main);

  // --------------------------------- Footer --------------------------------
  const footer = el('footer', 'mm-footer');

  if (finished) {
    const result = el('div', `mm-result${won ? ' is-won' : ' is-lost'}`);
    const title = won
      ? isPlayer
        ? 'You cracked the code!'
        : 'Codebreaker cracked the code!'
      : isPlayer
        ? 'Out of guesses — the code held.'
        : 'The code was not cracked.';
    result.appendChild(el('div', 'mm-result-title', title));
    result.appendChild(
      el(
        'div',
        'mm-result-sub',
        `${guessesUsed} guess${guessesUsed === 1 ? '' : 'es'} of ${maxGuesses} used · the secret is revealed above.`
      )
    );
    footer.appendChild(result);
  } else if (isSpectator) {
    const spect = el('div', 'mm-spectator-note');
    spect.appendChild(el('span', 'mm-spectator-title', 'Spectating'));
    spect.appendChild(
      el('span', 'mm-spectator-sub', 'You can follow the history; no controls in spectator mode.')
    );
    footer.appendChild(spect);
  } else {
    const builder = el('div', `mm-builder${controlsEnabled ? '' : ' is-disabled'}`);
    builder.setAttribute('aria-label', 'Build your guess');

    // Draft slots
    const slotsRow = el('div', 'mm-draft-row');
    slotsRow.appendChild(el('span', 'mm-label', 'Your guess'));
    const slots = el('div', 'mm-slots');
    for (let i = 0; i < pegs; i += 1) {
      const color = i < draft.length ? draft[i] : null;
      const slot = el('button', `mm-slot${color === null ? ' is-empty-slot' : ''}`);
      slot.type = 'button';
      slot.dataset.slot = String(i);
      if (color === null) {
        slot.disabled = true;
        slot.setAttribute('aria-label', `Position ${i + 1}: empty`);
      } else {
        slot.appendChild(makePeg(color));
        slot.setAttribute('aria-label', `Position ${i + 1}: ${colorName(color)}. Tap to remove.`);
        if (canEditDraft) {
          slot.addEventListener('click', () => {
            const next = normalizeDraft(selectedFrom, pegs, colors);
            if (i >= next.length) return;
            next.splice(i, 1);
            onSelect(next.length ? next : null);
          });
        } else {
          slot.disabled = true;
        }
      }
      slots.appendChild(slot);
    }
    slotsRow.appendChild(slots);
    builder.appendChild(slotsRow);

    // Palette
    const palette = el('div', 'mm-palette');
    palette.setAttribute('role', 'group');
    palette.setAttribute('aria-label', 'Color palette');
    const paletteDisabled = !canEditDraft || draft.length >= pegs;
    for (let color = 0; color < colors; color += 1) {
      const button = el('button', `mm-palette-btn mm-color-${color}-btn`);
      button.type = 'button';
      button.dataset.color = String(color);
      button.setAttribute('aria-label', `Add ${colorName(color)} peg`);
      button.title = colorName(color);
      const swatch = el('span', `mm-swatch mm-color-${color}`);
      swatch.setAttribute('aria-hidden', 'true');
      button.appendChild(swatch);
      button.appendChild(el('span', 'mm-palette-name', colorName(color)));
      if (paletteDisabled) {
        button.disabled = true;
      } else {
        button.addEventListener('click', () => {
          const next = normalizeDraft(selectedFrom, pegs, colors);
          if (next.length >= pegs) return;
          next.push(color);
          onSelect(next);
        });
      }
      palette.appendChild(button);
    }
    builder.appendChild(palette);

    // Actions
    const actions = el('div', 'mm-actions');
    let hintText;
    if (draft.length === 0) hintText = `Tap a color to fill the ${pegs}-peg code.`;
    else if (draft.length < pegs) hintText = 'Keep adding colors, or tap a peg to remove it.';
    else hintText = 'Ready — submit your guess.';
    if (!interactive) hintText = 'Waiting for the game state to settle…';
    const hint = el('span', 'mm-hint', hintText);
    actions.appendChild(hint);

    const buttons = el('div', 'mm-buttons');
    const backBtn = el('button', 'mm-btn mm-btn-ghost', 'Backspace');
    backBtn.type = 'button';
    backBtn.dataset.action = 'backspace';
    backBtn.disabled = !canEditDraft || draft.length === 0;
    if (!backBtn.disabled) {
      backBtn.addEventListener('click', () => {
        const next = normalizeDraft(selectedFrom, pegs, colors);
        next.pop();
        onSelect(next.length ? next : null);
      });
    }
    buttons.appendChild(backBtn);

    const clearBtn = el('button', 'mm-btn mm-btn-ghost', 'Clear');
    clearBtn.type = 'button';
    clearBtn.dataset.action = 'clear';
    clearBtn.disabled = !canEditDraft || draft.length === 0;
    if (!clearBtn.disabled) {
      clearBtn.addEventListener('click', () => onSelect(null));
    }
    buttons.appendChild(clearBtn);

    const submitBtn = el('button', 'mm-btn mm-btn-submit', 'Submit guess');
    submitBtn.type = 'button';
    submitBtn.dataset.action = 'submit';
    submitBtn.disabled = !canSubmit;
    if (canSubmit) {
      submitBtn.addEventListener('click', () => {
        if (typeof onMove === 'function') onMove(selectedMove);
      });
    }
    buttons.appendChild(submitBtn);
    actions.appendChild(buttons);
    builder.appendChild(actions);

    footer.appendChild(builder);
  }

  shell.appendChild(footer);
  boardEl.appendChild(shell);

  // Keep the newest history row visible on small screens (no timers/persistence).
  if (list && typeof list.scrollHeight === 'number') {
    list.scrollTop = list.scrollHeight;
  }
}

export default render;
