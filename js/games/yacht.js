// Yacht engine — Yahtzee-style head-to-head scorecard race.
// Pure, DOM-free, JSON-serializable, never mutates input state.
//
// SCORECARD (13 categories, in display order)
//   Upper: ones, twos, threes, fours, fives, sixes — sum of matching dice.
//          Upper subtotal >= 63 earns a 35 point bonus.
//   Lower: threeOfAKind / fourOfAKind — sum of all dice when at least 3 / 4
//          dice match; fullHouse — 25 (exactly 3 + 2); smallStraight — 30
//          (4 consecutive values); largeStraight — 40 (5 consecutive values);
//          yacht — 50 (five of a kind); chance — sum of all dice.
//
// TURN FLOW / PHASES
//   phase is 'roll' while rollsLeft > 0 (1..3) and 'score' when rollsLeft === 0.
//   At the start of a turn dice are [0,0,0,0,0] (not yet rolled), held is all
//   false and rollsLeft is 3. Moves:
//     { type: 'roll' }              roll every unheld die (rollsLeft - 1)
//     { type: 'hold', die }         toggle held die index 0..4 (only after at
//                                   least one roll and while rollsLeft > 0)
//     { type: 'score', category }   only legal after at least one roll and only
//                                   for an unused category; records the score
//                                   for the current seat and passes the turn.
//   After the 3rd roll (rollsLeft === 0, phase 'score') only score moves are
//   legal. When both scorecards have all 13 categories filled, status becomes
//   'finished'; the higher total wins and equal totals are a draw (winner
//   null, winnerLabel 'Draw').
//
// SEED / RNG
//   state.seed is a uint32; state.rngState advances deterministically with
//   mulberry32 on every roll, so the same seed produces the same dice. Pass
//   { seed: <number> } to createState for deterministic games.
//
// STATE
//   game, round, turn (0|1), status ('playing'|'finished'), winner (null|0|1),
//   winnerLabel (null|string), moveCount, dice[5], held[5], rollsLeft, phase
//   ('roll'|'score'), scorecards[2][category] = number|null, upperTotals[2],
//   upperBonus[2] (0|35), totals[2], seed, rngState, lastRoll, lastMove,
//   lastScore (number|null).

export const GAME_ID = 'yacht';
export const DICE_COUNT = 5;
export const MAX_ROLLS = 3;
export const BONUS_THRESHOLD = 63;
export const BONUS_VALUE = 35;

export const UPPER_CATEGORIES = Object.freeze([
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes'
]);

export const LOWER_CATEGORIES = Object.freeze([
  'threeOfAKind',
  'fourOfAKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'yacht',
  'chance'
]);

export const CATEGORIES = Object.freeze([...UPPER_CATEGORIES, ...LOWER_CATEGORIES]);

export const CATEGORY_LABELS = Object.freeze({
  ones: 'Ones',
  twos: 'Twos',
  threes: 'Threes',
  fours: 'Fours',
  fives: 'Fives',
  sixes: 'Sixes',
  threeOfAKind: 'Three of a Kind',
  fourOfAKind: 'Four of a Kind',
  fullHouse: 'Full House',
  smallStraight: 'Small Straight',
  largeStraight: 'Large Straight',
  yacht: 'Yacht',
  chance: 'Chance'
});

export const CATEGORY_SHORT_LABELS = Object.freeze({
  ones: 'Ones',
  twos: 'Twos',
  threes: 'Threes',
  fours: 'Fours',
  fives: 'Fives',
  sixes: 'Sixes',
  threeOfAKind: '3 of a Kind',
  fourOfAKind: '4 of a Kind',
  fullHouse: 'Full House',
  smallStraight: 'Sm. Straight',
  largeStraight: 'Lg. Straight',
  yacht: 'Yacht',
  chance: 'Chance'
});

const CATEGORY_SET = new Set(CATEGORIES);

// Accept a few conventional aliases on score moves while keeping canonical ids
// in legal moves and scorecards.
const CATEGORY_ALIASES = {
  threeOfKind: 'threeOfAKind',
  fourOfKind: 'fourOfAKind',
  threeOfAKind: 'threeOfAKind',
  fourOfAKind: 'fourOfAKind',
  yahtzee: 'yacht'
};

const UPPER_FACE = {
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6
};

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function normalizeCategory(category) {
  if (typeof category !== 'string') return null;
  if (CATEGORY_SET.has(category)) return category;
  if (Object.prototype.hasOwnProperty.call(CATEGORY_ALIASES, category)) {
    return CATEGORY_ALIASES[category];
  }
  return null;
}

function validateDice(dice) {
  if (!Array.isArray(dice) || dice.length !== DICE_COUNT) {
    throw new Error(`Invalid dice: expected an array of ${DICE_COUNT} values (1..6)`);
  }
  for (const die of dice) {
    if (!isInt(die) || die < 1 || die > 6) {
      throw new Error(`Invalid die face: ${JSON.stringify(die)} (expected 1..6)`);
    }
  }
}

function diceCounts(dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const die of dice) counts[die] += 1;
  return counts;
}

// Score a category for a 5-die roll. Throws on invalid category or dice.
export function categoryScore(category, dice) {
  const cat = normalizeCategory(category);
  if (!cat) {
    throw new Error(`Invalid category: ${JSON.stringify(category)}`);
  }
  validateDice(dice);

  const counts = diceCounts(dice);
  const sum = dice.reduce((total, die) => total + die, 0);

  if (Object.prototype.hasOwnProperty.call(UPPER_FACE, cat)) {
    const face = UPPER_FACE[cat];
    return counts[face] * face;
  }

  switch (cat) {
    case 'threeOfAKind':
      return counts.some((count) => count >= 3) ? sum : 0;
    case 'fourOfAKind':
      return counts.some((count) => count >= 4) ? sum : 0;
    case 'fullHouse': {
      let hasThree = false;
      let hasTwo = false;
      for (let face = 1; face <= 6; face += 1) {
        if (counts[face] === 3) hasThree = true;
        if (counts[face] === 2) hasTwo = true;
      }
      return hasThree && hasTwo ? 25 : 0;
    }
    case 'smallStraight': {
      for (let start = 1; start <= 3; start += 1) {
        let run = true;
        for (let face = start; face < start + 4; face += 1) {
          if (counts[face] === 0) {
            run = false;
            break;
          }
        }
        if (run) return 30;
      }
      return 0;
    }
    case 'largeStraight': {
      for (let start = 1; start <= 2; start += 1) {
        let run = true;
        for (let face = start; face < start + 5; face += 1) {
          if (counts[face] === 0) {
            run = false;
            break;
          }
        }
        if (run) return 40;
      }
      return 0;
    }
    case 'yacht':
      return counts.some((count) => count === 5) ? 50 : 0;
    case 'chance':
      return sum;
    default:
      throw new Error(`Invalid category: ${JSON.stringify(category)}`);
  }
}

export function emptyScorecard() {
  const card = {};
  for (const category of CATEGORIES) card[category] = null;
  return card;
}

function cloneScorecard(card) {
  const out = {};
  for (const category of CATEGORIES) {
    const value = card && Object.prototype.hasOwnProperty.call(card, category) ? card[category] : null;
    out[category] = Number.isFinite(value) ? value : null;
  }
  return out;
}

export function upperSubtotal(card) {
  if (!card || typeof card !== 'object') return 0;
  let total = 0;
  for (const category of UPPER_CATEGORIES) {
    const value = card[category];
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

export function lowerSubtotal(card) {
  if (!card || typeof card !== 'object') return 0;
  let total = 0;
  for (const category of LOWER_CATEGORIES) {
    const value = card[category];
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

export function upperBonusFor(upperTotal) {
  return upperTotal >= BONUS_THRESHOLD ? BONUS_VALUE : 0;
}

export function scorecardTotal(card, bonus) {
  return upperSubtotal(card) + lowerSubtotal(card) + (Number.isFinite(bonus) ? bonus : 0);
}

export function isScorecardComplete(card) {
  if (!card || typeof card !== 'object') return false;
  for (const category of CATEGORIES) {
    if (!Number.isFinite(card[category])) return false;
  }
  return true;
}

export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.floor(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    // FNV-1a hash for string seeds.
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

function resolveCreateSeed(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('createState options must be an object');
  }
  if (options.seed === undefined) return normalizeSeed(undefined);
  if (typeof options.seed !== 'number' || !Number.isFinite(options.seed)) {
    throw new Error(`Invalid seed: ${JSON.stringify(options.seed)} (expected a finite number)`);
  }
  return normalizeSeed(options.seed);
}

// Mulberry32 step: returns the next state and a float in [0, 1).
function nextRandom(rngState) {
  const nextState = ((rngState >>> 0) + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { rngState: nextState, value };
}

function validateStateShape(state) {
  return Boolean(
    state &&
      typeof state === 'object' &&
      Array.isArray(state.dice) &&
      state.dice.length === DICE_COUNT &&
      Array.isArray(state.held) &&
      state.held.length === DICE_COUNT &&
      Array.isArray(state.scorecards) &&
      state.scorecards.length === 2 &&
      state.scorecards.every((card) => card && typeof card === 'object') &&
      isInt(state.rollsLeft) &&
      (state.turn === 0 || state.turn === 1) &&
      typeof state.status === 'string'
  );
}

function legalMovesForState(state) {
  if (!validateStateShape(state) || state.status !== 'playing') return [];
  const moves = [];

  // Rolling and holding are available while rolls remain in phase 'roll'.
  // Holds are legal even before the first roll (they simply pre-mark dice;
  // the first roll always rolls all five dice and preserves the held marks).
  if (state.phase === 'roll' && state.rollsLeft > 0) {
    moves.push({ type: 'roll' });
    for (let die = 0; die < DICE_COUNT; die += 1) {
      moves.push({ type: 'hold', die });
    }
  }

  // Scoring is legal after at least one roll (rollsLeft < MAX_ROLLS).
  if (state.rollsLeft < MAX_ROLLS) {
    const card = state.scorecards[state.turn];
    for (const category of CATEGORIES) {
      if (card[category] === null || card[category] === undefined) {
        moves.push({ type: 'score', category });
      }
    }
  }

  return moves;
}

function applyRoll(state) {
  const firstRoll = state.rollsLeft === MAX_ROLLS;
  let rngState = state.rngState >>> 0;
  const dice = state.dice.slice();
  for (let die = 0; die < DICE_COUNT; die += 1) {
    // The first roll always rolls every die (pre-roll held marks only apply
    // to later rerolls and remain set).
    if (!firstRoll && state.held[die]) continue;
    const next = nextRandom(rngState);
    rngState = next.rngState;
    dice[die] = 1 + Math.floor(next.value * 6);
  }
  const rollsLeft = state.rollsLeft - 1;
  return {
    ...state,
    dice,
    rngState,
    rollsLeft,
    phase: rollsLeft > 0 ? 'roll' : 'score',
    lastRoll: dice.slice(),
    lastMove: { type: 'roll' },
    moveCount: (state.moveCount ?? 0) + 1
  };
}

function applyHold(state, die) {
  if (!isInt(die) || die < 0 || die >= DICE_COUNT) {
    throw new Error(`Invalid die index: ${JSON.stringify(die)} (expected integer 0..${DICE_COUNT - 1})`);
  }
  if (state.phase !== 'roll' || state.rollsLeft <= 0) {
    throw new Error('Cannot hold dice after the final roll; choose a category');
  }
  const held = state.held.slice();
  held[die] = !held[die];
  return {
    ...state,
    held,
    lastMove: { type: 'hold', die },
    moveCount: (state.moveCount ?? 0) + 1
  };
}

function applyScore(state, rawCategory) {
  const category = normalizeCategory(rawCategory);
  if (!category) {
    throw new Error(`Invalid category: ${JSON.stringify(rawCategory)}`);
  }
  if (state.rollsLeft === MAX_ROLLS) {
    throw new Error('Roll at least once before scoring a category');
  }
  const seat = state.turn;
  const current = state.scorecards[seat];
  if (current[category] !== null && current[category] !== undefined) {
    throw new Error(`Category '${category}' has already been scored`);
  }

  const score = categoryScore(category, state.dice);
  const scorecards = state.scorecards.map(cloneScorecard);
  scorecards[seat][category] = score;

  const upperTotals = [0, 0];
  const upperBonus = [0, 0];
  const totals = [0, 0];
  for (let side = 0; side < 2; side += 1) {
    upperTotals[side] = upperSubtotal(scorecards[side]);
    upperBonus[side] = upperBonusFor(upperTotals[side]);
    totals[side] = scorecardTotal(scorecards[side], upperBonus[side]);
  }

  const moveCount = (state.moveCount ?? 0) + 1;
  const lastMove = { type: 'score', category };
  const complete = isScorecardComplete(scorecards[0]) && isScorecardComplete(scorecards[1]);

  if (complete) {
    let winner = null;
    if (totals[0] > totals[1]) winner = 0;
    else if (totals[1] > totals[0]) winner = 1;
    const winnerLabel = winner === null ? 'Draw' : winner === 0 ? 'South' : 'Guest';
    return {
      ...state,
      scorecards,
      upperTotals,
      upperBonus,
      totals,
      status: 'finished',
      winner,
      winnerLabel,
      lastMove,
      lastScore: score,
      moveCount
    };
  }

  return {
    ...state,
    scorecards,
    upperTotals,
    upperBonus,
    totals,
    turn: 1 - seat,
    dice: new Array(DICE_COUNT).fill(0),
    held: new Array(DICE_COUNT).fill(false),
    rollsLeft: MAX_ROLLS,
    phase: 'roll',
    lastMove,
    lastScore: score,
    moveCount
  };
}

export const yacht = {
  id: GAME_ID,
  name: 'Yacht',
  CATEGORIES,
  UPPER_CATEGORIES,
  LOWER_CATEGORIES,
  CATEGORY_LABELS,

  createState(round = 1, options = {}) {
    const seed = resolveCreateSeed(options);
    return {
      game: GAME_ID,
      round,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      moveCount: 0,
      dice: new Array(DICE_COUNT).fill(0),
      held: new Array(DICE_COUNT).fill(false),
      rollsLeft: MAX_ROLLS,
      phase: 'roll',
      scorecards: [emptyScorecard(), emptyScorecard()],
      upperTotals: [0, 0],
      upperBonus: [0, 0],
      totals: [0, 0],
      seed,
      rngState: seed,
      lastRoll: null,
      lastMove: null,
      lastScore: null
    };
  },

  legalMoves(state) {
    return legalMovesForState(state);
  },

  applyMove(state, move, seatIndex) {
    if (!validateStateShape(state)) {
      throw new Error('Invalid yacht state');
    }
    if (state.status !== 'playing') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || typeof move.type !== 'string') {
      throw new Error('Invalid move: expected an object with a type');
    }

    if (move.type === 'roll') {
      if (state.phase !== 'roll' || state.rollsLeft <= 0) {
        throw new Error('No rolls left; choose a category');
      }
      return applyRoll(state);
    }
    if (move.type === 'hold') {
      return applyHold(state, move.die);
    }
    if (move.type === 'score') {
      return applyScore(state, move.category);
    }
    throw new Error(`Unknown move type: ${JSON.stringify(move.type)}`);
  }
};

export default yacht;
