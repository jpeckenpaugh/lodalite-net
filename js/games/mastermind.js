// Mastermind — pure, DOM-free, JSON-serializable solo code-breaking engine.
//
// One player (seat 0) tries to crack a hidden 4-peg code chosen from 6 colors
// (ids 0..5, repeats allowed) within 10 guesses.
//
// Moves are `{ guess: [c0, c1, c2, c3] }` where every color is an integer
// 0..5. `legalMoves(state)` returns all 6^4 = 1296 possible guesses in
// lexicographic order while the game is playing (and [] once finished).
//
// Feedback per guess:
//   exact     — pegs that match the secret in both color and position (black)
//   misplaced — pegs with a matching color in the wrong position (white)
// Duplicates are handled correctly: each secret peg can only be matched once
// (computed by removing exact matches, then taking the minimum remaining color
// count per color).
//
// The game ends immediately when a guess scores 4 exact pegs:
//   status: 'finished', winner: 0, result: 'won', winnerLabel: 'Codebreaker'
// After the 10th wrong guess:
//   status: 'finished', winner: 1, result: 'lost', winnerLabel: 'Hidden Code'
// Turn is always 0 (solo table). Spectators are represented by mySeat = null
// in the renderer, never in engine state.

export const GAME_ID = 'mastermind';
export const PEGS = 4;
export const COLOR_COUNT = 6;
export const MAX_GUESSES = 10;
export const TOTAL_CODES = COLOR_COUNT ** PEGS;
export const COLOR_NAMES = ['Coral', 'Gold', 'Teal', 'Azure', 'Violet', 'Ivory'];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// Deterministic PRNG used to pick the secret from the seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed);
  }
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function roundSeed(seed, round) {
  // Mixing the round keeps each round fresh while staying fully deterministic.
  return (seed ^ Math.imul(round >>> 0, 0x9e3779b9)) >>> 0;
}

function isValidPegList(value, pegs = PEGS, colors = COLOR_COUNT) {
  if (!Array.isArray(value) || value.length !== pegs) return false;
  for (const color of value) {
    if (!isInt(color) || color < 0 || color >= colors) return false;
  }
  return true;
}

function validateSecret(secret, pegs, colors) {
  if (!isValidPegList(secret, pegs, colors)) {
    throw new Error(
      `Invalid secret: expected an array of ${pegs} colors in 0..${colors - 1}`
    );
  }
  return secret.slice();
}

function pickSecret(seed, round) {
  const rand = mulberry32(roundSeed(seed, round));
  const secret = [];
  for (let i = 0; i < PEGS; i += 1) {
    secret.push(Math.floor(rand() * COLOR_COUNT));
  }
  return secret;
}

// Exact (black) and misplaced (white) feedback for a full 4-peg guess.
export function scoreGuess(guess, secret) {
  const pegs = Array.isArray(secret) ? secret.length : PEGS;
  const colors = COLOR_COUNT;
  let exact = 0;
  const secretCounts = new Array(colors).fill(0);
  const guessCounts = new Array(colors).fill(0);
  for (let i = 0; i < pegs; i += 1) {
    const g = guess[i];
    const s = secret[i];
    if (g === s) {
      exact += 1;
    } else {
      if (isInt(g) && g >= 0 && g < colors) guessCounts[g] += 1;
      if (isInt(s) && s >= 0 && s < colors) secretCounts[s] += 1;
    }
  }
  let misplaced = 0;
  for (let color = 0; color < colors; color += 1) {
    misplaced += Math.min(guessCounts[color], secretCounts[color]);
  }
  return { exact, misplaced };
}

function cloneStateForUpdate(state) {
  return {
    ...state,
    secret: Array.isArray(state.secret) ? state.secret.slice() : [],
    guesses: Array.isArray(state.guesses)
      ? state.guesses.map((row) => ({
          guess: Array.isArray(row?.guess) ? row.guess.slice() : [],
          exact: row?.exact,
          misplaced: row?.misplaced
        }))
      : []
  };
}

function buildGuesses(pegs, colors) {
  const moves = [];
  const guess = new Array(pegs).fill(0);
  const total = colors ** pegs;
  for (let code = 0; code < total; code += 1) {
    let rest = code;
    for (let i = pegs - 1; i >= 0; i -= 1) {
      guess[i] = rest % colors;
      rest = Math.floor(rest / colors);
    }
    moves.push({ guess: guess.slice() });
  }
  return moves;
}

export const mastermind = {
  id: GAME_ID,
  name: 'Mastermind',
  pegs: PEGS,
  colors: COLOR_COUNT,
  maxGuesses: MAX_GUESSES,
  colorNames: COLOR_NAMES,
  scoreGuess,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const seed = normalizeSeed(options.seed);
    const secret =
      options.secret !== undefined
        ? validateSecret(options.secret, PEGS, COLOR_COUNT)
        : pickSecret(seed, round);
    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      result: null,
      round,
      moveCount: 0,
      seed,
      pegs: PEGS,
      colors: COLOR_COUNT,
      maxGuesses: MAX_GUESSES,
      secret,
      guesses: []
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (state.status !== undefined && state.status !== 'playing') return [];
    if (state.turn !== undefined && state.turn !== 0) return [];
    return buildGuesses(PEGS, COLOR_COUNT);
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object' || state.game !== GAME_ID) {
      throw new Error('Invalid mastermind state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (state.status !== 'playing') {
      throw new Error(`Invalid game status: ${String(state.status)}`);
    }
    if (seatIndex !== 0) {
      throw new Error(`Invalid seat index: ${String(seatIndex)} (Mastermind is a one-player game)`);
    }
    if (state.turn !== 0) {
      throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { guess: [c0, c1, c2, c3] }');
    }
    if (move.type !== undefined && move.type !== 'guess') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const guess = move.guess;
    if (!isValidPegList(guess, PEGS, COLOR_COUNT)) {
      throw new Error(
        `Invalid guess: expected an array of ${PEGS} colors in 0..${COLOR_COUNT - 1}`
      );
    }
    if (!Array.isArray(state.secret) || state.secret.length !== PEGS) {
      throw new Error('Invalid mastermind state: missing secret');
    }

    const next = cloneStateForUpdate(state);
    const copiedGuess = guess.slice();
    const { exact, misplaced } = scoreGuess(copiedGuess, state.secret);
    next.guesses.push({ guess: copiedGuess, exact, misplaced });
    next.moveCount = (state.moveCount ?? 0) + 1;

    const maxGuesses = isInt(state.maxGuesses) && state.maxGuesses > 0 ? state.maxGuesses : MAX_GUESSES;
    if (exact === PEGS) {
      next.status = 'finished';
      next.winner = 0;
      next.result = 'won';
      next.winnerLabel = 'Codebreaker';
    } else if (next.guesses.length >= maxGuesses) {
      next.status = 'finished';
      next.winner = 1;
      next.result = 'lost';
      next.winnerLabel = 'Hidden Code';
    }
    return next;
  }
};

export default mastermind;
