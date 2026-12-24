// Spelling Bee renderer — full-stage solo honeycomb word puzzle.  Rebuilt
// completely from state / legalMoves on every call; no timers or network.
//
// Solo table: mySeat === 0 is the player; mySeat === null (or any other value)
// is a spectator.  interactive is true only when the human can act.  Spectators
// and non-interactive boards show the hive, stats and found words but all
// controls are disabled and no callbacks fire.
//
// Interaction:
//   - Tap a hive letter -> appends it to the entry box (local only).
//   - Type a word and press Submit / Enter -> validates against legalMoves and
//     calls onMove(exact legal `{type:'word', word}` object).  Invalid entries
//     show a short inline message (already found, missing center, outside
//     letters, unknown word, too short) and never call onMove.
//   - Shuffle hive -> locally rearranges the six outer letters; the center
//     never moves and the game state is untouched.
//   - End puzzle -> onMove(exact legal `{type:'giveUp'}` object).
//   - Found words are grouped by length; pangrams carry a star label.
//   - Finished games show a win (cleared) or ended banner.

import { rankFor, progressFor } from '../games/spelling-bee.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function setStyle(node, prop, value) {
  if (node.style && typeof node.style.setProperty === 'function') {
    node.style.setProperty(prop, value);
    return;
  }
  try {
    node.style = { ...(node.style || {}), [prop]: value };
  } catch {
    // DOM shim without writable style; dataset carries the same value.
  }
}

function normalizeHive(state) {
  const raw = Array.isArray(state.letters)
    ? state.letters
        .map((letter) => (typeof letter === 'string' ? letter.trim().toUpperCase() : ''))
        .filter((letter) => /^[A-Z]$/.test(letter))
    : [];
  let center =
    typeof state.center === 'string' ? state.center.trim().toUpperCase() : '';
  if (!/^[A-Z]$/.test(center)) center = raw[0] || '';
  const outer = [];
  for (const letter of raw) {
    if (letter !== center && !outer.includes(letter)) outer.push(letter);
  }
  while (outer.length < 6) outer.push('');
  return { center, outer: outer.slice(0, 6) };
}

function normalizeFound(state) {
  if (!Array.isArray(state.found)) return [];
  const out = [];
  for (const entry of state.found) {
    if (!entry || typeof entry !== 'object') continue;
    const word = typeof entry.word === 'string' ? entry.word.toUpperCase() : '';
    if (!word) continue;
    out.push({
      word,
      points: num(entry.points, 0),
      pangram: Boolean(entry.pangram)
    });
  }
  return out;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-spelling-bee';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : {};
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 ? 0 : null;
  const playing = state.status !== 'finished';
  const interactive = Boolean(opts.interactive);
  const canPlay = interactive && mySeat === 0 && playing;

  const { center, outer } = normalizeHive(state);
  const found = normalizeFound(state);
  const score = num(state.score, 0);
  const maxScore = num(state.maxScore, 0);
  const progress =
    state.progress !== undefined && Number.isFinite(Number(state.progress))
      ? Math.max(0, Math.min(1, Number(state.progress)))
      : progressFor(score, maxScore);
  const rank =
    typeof state.rank === 'string' && state.rank ? state.rank : rankFor(score, maxScore);
  const possibleCount = num(
    state.possibleCount,
    found.length + legalMoves.filter((m) => m && m.type === 'word').length
  );
  const progressPercent = Math.round(progress * 100);
  const giveUpMove = legalMoves.find((m) => m && typeof m === 'object' && m.type === 'giveUp') || null;
  const cleared = state.winner === 0 || state.result === 'cleared';
  const lettersSet = new Set([center, ...outer].filter(Boolean));

  const stage = el('div', 'sb-stage');

  // ---- Header ----
  const head = el('header', 'sb-head');
  const brand = el('div', 'sb-brand');
  brand.append(el('span', 'sb-title', 'Spelling Bee'));
  if (state.round !== undefined && state.round !== null && state.round !== '') {
    brand.append(el('span', 'sb-round', `Round ${state.round}`));
  }
  head.append(brand);

  let statusLabel;
  if (!playing) {
    statusLabel = cleared
      ? `Cleared · ${found.length}/${possibleCount} words`
      : `Ended · ${found.length}/${possibleCount} words`;
  } else if (mySeat === null) {
    statusLabel = `Spectating · ${found.length}/${possibleCount} words`;
  } else if (!interactive) {
    statusLabel = `Paused · ${found.length}/${possibleCount} words`;
  } else {
    statusLabel = `Playing · ${found.length}/${possibleCount} words`;
  }
  const statusEl = el('div', 'sb-status', statusLabel);
  statusEl.classList.add(
    !playing ? 'is-finished' : mySeat === 0 && interactive ? 'is-yours' : 'is-theirs'
  );
  statusEl.setAttribute('role', 'status');
  head.append(statusEl);
  stage.append(head);

  // ---- Finished banner ----
  if (!playing) {
    const banner = el('div', `sb-banner ${cleared ? 'is-win' : 'is-ended'}`);
    banner.setAttribute('role', 'status');
    banner.append(el('span', 'sb-banner-badge', cleared ? 'QUEEN BEE' : 'ENDED'));
    const copy = el('div', 'sb-banner-copy');
    copy.append(
      el('strong', 'sb-banner-title', cleared ? 'Puzzle cleared!' : 'Puzzle ended')
    );
    copy.append(
      el(
        'span',
        'sb-banner-text',
        cleared
          ? `You found all ${possibleCount} words for ${score} points.`
          : `You found ${found.length} of ${possibleCount} words for ${score} points.`
      )
    );
    banner.append(copy);
    stage.append(banner);
  }

  // ---- Main: hive + side panel ----
  const main = el('div', 'sb-main');

  const hiveWrap = el('section', 'sb-hive-wrap');
  hiveWrap.setAttribute('aria-label', 'Letter hive');
  const hive = el('div', 'sb-hive');
  hive.setAttribute('role', 'group');
  hive.setAttribute('aria-label', 'Seven-letter honeycomb');
  hiveWrap.append(hive);

  const actions = el('div', 'sb-actions');
  const shuffleBtn = el('button', 'sb-shuffle', 'Shuffle hive');
  shuffleBtn.type = 'button';
  shuffleBtn.setAttribute('aria-label', 'Shuffle the six outer letters');
  const giveUpBtn = el('button', 'sb-giveup', 'End puzzle');
  giveUpBtn.type = 'button';
  giveUpBtn.disabled = !canPlay || !giveUpMove;
  actions.append(shuffleBtn, giveUpBtn);
  hiveWrap.append(actions);

  // ---- Side panel ----
  const side = el('aside', 'sb-side');
  const stats = el('div', 'sb-stats');

  const scoreCard = el('div', 'sb-stat sb-score-card');
  scoreCard.append(el('span', 'sb-stat-label', 'Score'));
  const scoreLine = el('div', 'sb-score-line');
  scoreLine.append(el('span', 'sb-score-value', String(score)));
  scoreLine.append(el('span', 'sb-score-max', `/ ${maxScore}`));
  scoreCard.append(scoreLine);
  stats.append(scoreCard);

  const wordsCard = el('div', 'sb-stat sb-words-card');
  wordsCard.append(el('span', 'sb-stat-label', 'Words'));
  const wordsLine = el('div', 'sb-words-line');
  wordsLine.append(el('span', 'sb-words-found', String(found.length)));
  wordsLine.append(el('span', 'sb-words-total', `/ ${possibleCount}`));
  wordsCard.append(wordsLine);
  stats.append(wordsCard);

  const rankCard = el('div', 'sb-stat sb-rank-card');
  const rankHead = el('div', 'sb-rank-head');
  rankHead.append(el('span', 'sb-stat-label', 'Rank'));
  rankHead.append(el('span', 'sb-rank-name', rank));
  const bar = el('div', 'sb-progress');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', 'Score progress');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(maxScore));
  bar.setAttribute('aria-valuenow', String(score));
  const fill = el('div', 'sb-progress-fill');
  fill.dataset.progress = String(progressPercent);
  setStyle(fill, 'width', `${progressPercent}%`);
  bar.append(fill);
  rankCard.append(rankHead, bar);
  stats.append(rankCard);
  side.append(stats);

  const foundHead = el('div', 'sb-found-head');
  foundHead.append(el('span', 'sb-found-title', 'Found words'));
  foundHead.append(el('span', 'sb-found-count', `${found.length} found`));
  side.append(foundHead);

  const foundEl = el('div', 'sb-found');
  foundEl.setAttribute('role', 'list');
  foundEl.setAttribute('aria-label', 'Found words grouped by length');
  if (found.length === 0) {
    foundEl.append(el('p', 'sb-found-empty', 'No words found yet.'));
  } else {
    const groups = new Map();
    for (const entry of found) {
      const length = entry.word.length;
      if (!groups.has(length)) groups.set(length, []);
      groups.get(length).push(entry);
    }
    const lengths = [...groups.keys()].sort((a, b) => a - b);
    for (const length of lengths) {
      const items = groups.get(length);
      const group = el('section', `sb-group sb-group-${length}`);
      group.dataset.length = String(length);
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', `${length} letter words`);
      const title = el('h3', 'sb-group-title');
      title.append(el('span', 'sb-group-length', `${length} letters`));
      title.append(el('span', 'sb-group-count', String(items.length)));
      const wordsWrap = el('div', 'sb-group-words');
      for (const item of items) {
        const chip = el('span', `sb-word${item.pangram ? ' is-pangram' : ''}`);
        chip.setAttribute('role', 'listitem');
        chip.dataset.word = item.word;
        if (item.pangram) chip.dataset.pangram = 'true';
        chip.append(el('span', 'sb-word-text', item.word));
        if (item.pangram) chip.append(el('span', 'sb-word-flag', 'PANGRAM'));
        chip.append(el('span', 'sb-word-pts', `+${item.points}`));
        wordsWrap.append(chip);
      }
      group.append(title, wordsWrap);
      foundEl.append(group);
    }
  }
  side.append(foundEl);
  main.append(hiveWrap, side);
  stage.append(main);

  // ---- Entry form ----
  const form = el('form', 'sb-form');
  form.setAttribute('novalidate', '');
  const inputRow = el('div', 'sb-inputrow');
  const input = el('input', 'sb-input');
  input.type = 'text';
  input.maxLength = 8;
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('aria-label', 'Enter a word');
  input.disabled = !canPlay;
  if (canPlay) input.placeholder = 'Type a word…';
  else if (!playing) input.placeholder = cleared ? 'Puzzle cleared' : 'Puzzle ended';
  else if (mySeat === null) input.placeholder = 'Spectating';
  else input.placeholder = 'Not available';
  const submitBtn = el('button', 'sb-submit', 'Submit');
  submitBtn.type = 'button';
  submitBtn.disabled = !canPlay;
  inputRow.append(input, submitBtn);
  form.append(inputRow);

  const msg = el('div', 'sb-msg', '');
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  if (canPlay) {
    msg.textContent = `Words are 4+ letters and must include ${center || 'the center letter'}.`;
  } else if (!playing) {
    msg.textContent = cleared ? 'All words found.' : 'Round ended.';
  } else if (mySeat === null) {
    msg.textContent = 'Spectating: controls are disabled.';
  }
  form.append(msg);
  stage.append(form);

  function setMsg(text, isError) {
    msg.textContent = text;
    if (msg.classList && typeof msg.classList.toggle === 'function') {
      msg.classList.toggle('is-error', Boolean(isError));
    }
  }

  function focusInput() {
    if (typeof input.focus === 'function') input.focus();
  }

  function submit() {
    if (!canPlay) return;
    const raw = String(input.value || '')
      .trim()
      .toUpperCase();
    if (!raw) {
      setMsg('Type a word first.', true);
      focusInput();
      return;
    }
    if (!/^[A-Z]+$/.test(raw)) {
      setMsg('Use letters A to Z only.', true);
      focusInput();
      return;
    }
    if (raw.length < 4) {
      setMsg('Words must be at least 4 letters.', true);
      focusInput();
      return;
    }
    if (raw.length > 8) {
      setMsg('Words can be at most 8 letters.', true);
      focusInput();
      return;
    }
    if (found.some((entry) => entry.word === raw)) {
      setMsg(`“${raw}” has already been found.`, true);
      focusInput();
      return;
    }
    if ([...raw].some((letter) => !lettersSet.has(letter))) {
      setMsg('Use only the letters in the hive.', true);
      focusInput();
      return;
    }
    if (center && !raw.includes(center)) {
      setMsg(`Every word must include the center letter ${center}.`, true);
      focusInput();
      return;
    }
    const wordMove = legalMoves.find(
      (move) =>
        move &&
        typeof move === 'object' &&
        move.type === 'word' &&
        typeof move.word === 'string' &&
        move.word.toUpperCase() === raw
    );
    if (!wordMove) {
      setMsg(`“${raw}” is not a valid word for this hive.`, true);
      focusInput();
      return;
    }
    setMsg('', false);
    input.value = '';
    if (typeof opts.onMove === 'function') opts.onMove(wordMove);
  }

  function letterNode(letter, slot, isCenter) {
    const node = el(
      'button',
      `sb-letter sb-pos-${slot}${isCenter ? ' is-center' : ''}`
    );
    node.type = 'button';
    node.dataset.letter = letter;
    node.dataset.slot = String(slot);
    node.setAttribute('aria-label', isCenter ? `Center letter ${letter}` : `Add letter ${letter}`);
    const face = el('span', 'sb-letter-face');
    face.append(el('span', 'sb-letter-glyph', letter));
    node.append(face);
    node.disabled = !canPlay;
    node.addEventListener('click', () => {
      if (!canPlay) return;
      input.value = String(input.value || '').toUpperCase() + letter;
      if (msg.classList && msg.classList.contains && msg.classList.contains('is-error')) {
        setMsg('', false);
      }
      focusInput();
    });
    return node;
  }

  function paintHive() {
    hive.replaceChildren();
    if (!center && outer.every((letter) => !letter)) {
      hive.append(el('p', 'sb-hive-empty', 'No letters available.'));
      return;
    }
    if (center) hive.append(letterNode(center, 'center', true));
    outer.forEach((letter, slot) => {
      if (letter) hive.append(letterNode(letter, slot, false));
    });
  }
  paintHive();

  const outerOrder = outer.slice();
  shuffleBtn.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    for (let i = outerOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const bounded = j >= 0 && j <= i ? j : 0;
      const tmp = outerOrder[i];
      outerOrder[i] = outerOrder[bounded];
      outerOrder[bounded] = tmp;
    }
    for (let slot = 0; slot < outer.length; slot += 1) outer[slot] = outerOrder[slot];
    paintHive();
  });

  giveUpBtn.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (!canPlay || !giveUpMove) return;
    if (typeof opts.onMove === 'function') opts.onMove(giveUpMove);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      if (typeof event.preventDefault === 'function') event.preventDefault();
      submit();
    }
  });
  submitBtn.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    submit();
  });
  form.addEventListener('submit', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    submit();
  });

  boardEl.append(stage);
}

export default render;
