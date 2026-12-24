// Mastermind solver AI — pure, DOM-free, never throws, always returns a
// legal guess move (or null when there are no legal moves).
//
// Visible-information discipline: the solver reads ONLY the feedback history
// in state.guesses (and maxGuesses). It NEVER inspects state.secret.
//
// Difficulty tiers:
//   easy    — uniformly random legal guess. Weak, loose, occasionally lucky.
//   regular — keeps the set of codes consistent with all feedback, and picks
//             the consistent candidate that splits the remaining set best
//             (minimax over the candidate set; stereotyped opening 0011).
//   pro     — Knuth-style minimax over all 1296 possible guesses (not just
//             consistent candidates) to minimise the worst-case remaining
//             bucket, with expected-size and candidate tie-breaks. Guaranteed
//             to guess a consistent candidate on the final allowed guess.
//
// Typical decision latency is well under 150ms on the first feedback turn
// (the heaviest case: ~1296 guesses x <= 256 consistent codes) and near zero
// afterwards.

export const PEGS = 4;
export const COLOR_COUNT = 6;
export const TOTAL_CODES = COLOR_COUNT ** PEGS;
export const MAX_GUESSES = 10;

// Classic opening 0011 (Knuth's 1122 with zero-based colors).
const OPENING_GUESS = [0, 0, 1, 1];

const DIGITS = new Uint8Array(TOTAL_CODES * PEGS);
const CODES = new Array(TOTAL_CODES);
for (let code = 0; code < TOTAL_CODES; code += 1) {
  const digits = [];
  let rest = code;
  for (let i = PEGS - 1; i >= 0; i -= 1) {
    digits[i] = rest % COLOR_COUNT;
    rest = Math.floor(rest / COLOR_COUNT);
    DIGITS[code * PEGS + i] = digits[i];
  }
  CODES[code] = digits;
}

const ALL_CODES = Array.from({ length: TOTAL_CODES }, (_, i) => i);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidGuess(guess) {
  if (!Array.isArray(guess) || guess.length !== PEGS) return false;
  for (const color of guess) {
    if (!isInt(color) || color < 0 || color >= COLOR_COUNT) return false;
  }
  return true;
}

function guessIndex(guess) {
  let index = 0;
  for (let i = 0; i < PEGS; i += 1) {
    index = index * COLOR_COUNT + guess[i];
  }
  return index;
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const idx = Math.floor(Math.random() * list.length);
  return list[idx >= 0 && idx < list.length ? idx : 0];
}

// Feedback bucket code: exact * 5 + misplaced (0..24, 14 reachable values).
const _secretCounts = new Uint8Array(COLOR_COUNT);
const _guessCounts = new Uint8Array(COLOR_COUNT);

function feedbackCode(guessIdx, secretIdx) {
  const gb = guessIdx * PEGS;
  const sb = secretIdx * PEGS;
  for (let c = 0; c < COLOR_COUNT; c += 1) {
    _secretCounts[c] = 0;
    _guessCounts[c] = 0;
  }
  let exact = 0;
  for (let i = 0; i < PEGS; i += 1) {
    const g = DIGITS[gb + i];
    const s = DIGITS[sb + i];
    if (g === s) exact += 1;
    else {
      _guessCounts[g] += 1;
      _secretCounts[s] += 1;
    }
  }
  let misplaced = 0;
  for (let c = 0; c < COLOR_COUNT; c += 1) {
    const g = _guessCounts[c];
    const s = _secretCounts[c];
    misplaced += g < s ? g : s;
  }
  return exact * 5 + misplaced;
}

function consistentCodes(guesses) {
  let candidates = ALL_CODES;
  if (!Array.isArray(guesses) || guesses.length === 0) return candidates;
  for (const row of guesses) {
    if (!row || typeof row !== 'object') continue;
    if (!isValidGuess(row.guess)) continue;
    if (!isInt(row.exact) || !isInt(row.misplaced)) continue;
    if (row.exact < 0 || row.exact > PEGS || row.misplaced < 0 || row.misplaced > PEGS) continue;
    const guessIdx = guessIndex(row.guess);
    const wanted = row.exact * 5 + row.misplaced;
    candidates = candidates.filter((code) => feedbackCode(guessIdx, code) === wanted);
    if (candidates.length === 0) return ALL_CODES.slice();
  }
  return candidates === ALL_CODES ? ALL_CODES.slice() : candidates;
}

function legalGuessMoves(legal) {
  const moves = [];
  if (!Array.isArray(legal)) return moves;
  for (const move of legal) {
    if (move && typeof move === 'object' && isValidGuess(move.guess)) moves.push(move);
  }
  return moves;
}

function buildLegalMaps(validMoves) {
  const byIndex = new Map();
  for (const move of validMoves) {
    const idx = guessIndex(move.guess);
    if (!byIndex.has(idx)) byIndex.set(idx, move);
  }
  return byIndex;
}

function bestSplit(candidates, guessPool, preferCandidate) {
  const buckets = new Int16Array(25);
  const candidateSet = preferCandidate ? new Set(candidates) : null;
  let bestGuess = -1;
  let bestMax = Infinity;
  let bestSumSq = Infinity;
  let bestPenalty = 1;

  for (const g of guessPool) {
    buckets.fill(0);
    for (let k = 0; k < candidates.length; k += 1) {
      buckets[feedbackCode(g, candidates[k])] += 1;
    }
    let max = 0;
    let sumSq = 0;
    for (let b = 0; b < 25; b += 1) {
      const count = buckets[b];
      if (count > max) max = count;
      sumSq += count * count;
    }
    const penalty = candidateSet && !candidateSet.has(g) ? 1 : 0;
    if (
      max < bestMax ||
      (max === bestMax && sumSq < bestSumSq) ||
      (max === bestMax && sumSq === bestSumSq && penalty < bestPenalty)
    ) {
      bestGuess = g;
      bestMax = max;
      bestSumSq = sumSq;
      bestPenalty = penalty;
    }
  }
  return bestGuess;
}

function decide(state, level, validMoves) {
  const byIndex = buildLegalMaps(validMoves);
  if (byIndex.size === 0) return pickRandom(validMoves);

  // Easy: pure random legal guess (uses Math.random only here / fallback).
  if (level === 'easy') {
    return pickRandom(validMoves);
  }

  const obj = state && typeof state === 'object' ? state : {};
  const history = Array.isArray(obj.guesses) ? obj.guesses : [];
  const maxGuesses =
    isInt(obj.maxGuesses) && obj.maxGuesses > 0 ? obj.maxGuesses : MAX_GUESSES;
  const remaining = Math.max(1, maxGuesses - history.length);
  const candidates = consistentCodes(history);

  // Opening book: deterministic, strong classic split.
  if (history.length === 0) {
    const openingIdx = guessIndex(OPENING_GUESS);
    const openingMove = byIndex.get(openingIdx);
    if (openingMove) return openingMove;
    const firstCandidate = candidates.find((idx) => byIndex.has(idx));
    if (firstCandidate !== undefined) return byIndex.get(firstCandidate);
    return pickRandom(validMoves);
  }

  // Last allowed guess (or a solved candidate set): commit to a consistent code.
  if (candidates.length === 1 || remaining <= 1) {
    for (const idx of candidates) {
      if (byIndex.has(idx)) return byIndex.get(idx);
    }
    return pickRandom(validMoves);
  }

  let guessPool;
  if (level === 'regular') {
    // Only consider consistent candidates (simpler, human-like elimination).
    guessPool = candidates.filter((idx) => byIndex.has(idx));
    if (guessPool.length === 0) guessPool = Array.from(byIndex.keys());
    if (guessPool.length > 260) {
      const step = Math.ceil(guessPool.length / 200);
      guessPool = guessPool.filter((_, i) => i % step === 0);
    }
  } else {
    // Pro: Knuth minimax over every legal guess for a tighter split.
    guessPool = Array.from(byIndex.keys());
    if (candidates.length > 360 && guessPool.length > 240) {
      // Defensive cap for abnormal/inconsistent histories.
      const step = Math.ceil(guessPool.length / 220);
      guessPool = guessPool.filter((_, i) => i % step === 0);
      const openingIdx = guessIndex(OPENING_GUESS);
      if (byIndex.has(openingIdx) && !guessPool.includes(openingIdx)) {
        guessPool.push(openingIdx);
      }
    }
  }

  const chosen = bestSplit(candidates, guessPool, true);
  if (chosen >= 0 && byIndex.has(chosen)) return byIndex.get(chosen);
  return pickRandom(validMoves);
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  try {
    moves = Array.isArray(legal) ? legal.filter((m) => m && typeof m === 'object') : [];
  } catch {
    moves = [];
  }
  if (moves.length === 0) {
    try {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const computed = engine.legalMoves(state);
        if (Array.isArray(computed)) moves = computed.filter((m) => m && typeof m === 'object');
      }
    } catch {
      moves = [];
    }
  }
  if (moves.length === 0) return null;

  const difficulty = level === 'easy' || level === 'regular' || level === 'pro' ? level : 'regular';
  // Seat is unused in this solo game; keep the signature symmetric and safe.
  void seat;

  try {
    const validMoves = legalGuessMoves(moves);
    if (validMoves.length === 0) return pickRandom(moves);
    const chosen = decide(state, difficulty, validMoves);
    if (chosen && moves.includes(chosen)) return chosen;
    if (chosen) {
      // Defensive: match by value and return the engine's exact legal object.
      const idx = isValidGuess(chosen.guess) ? guessIndex(chosen.guess) : -1;
      const match = validMoves.find((m) => guessIndex(m.guess) === idx);
      if (match) return match;
    }
  } catch {
    // Fall through to a random legal move.
  }

  try {
    return pickRandom(moves) || moves[0] || null;
  } catch {
    return moves[0] || null;
  }
}

export const chooseMastermindMove = chooseMove;
export default chooseMove;
