// Farkle engine — six-dice push-your-luck duel. Pure, DOM-free,
// JSON-serializable, immutable: applyMove never mutates its input state.
//
// SCORING TABLE (exact implementation, exported as SCORING_TABLE)
//   Single 1 ............................. 100
//   Single 5 ............................. 50
//   Three of a kind, 1s ................. 1,000
//   Three of a kind, 2s..6s ............. face x 100 (200..600)
//   Four of a kind (any face) ........... 1,000
//   Five of a kind (any face) ........... 2,000
//   Six of a kind (any face) ............ 3,000
//   Straight 1-2-3-4-5-6 ................ 1,500
//   Three pairs (6 dice, three faces x2) . 1,500
//   Two triplets (6 dice, two faces x3) .. 2,500
//
// A roll or a kept selection is scored by that table. Group of a kind uses
// the group value alone: four 1s score 1,000 (not 1,000 + 100), and four 2s
// score 1,000 (not 200 + 200). Different faces in the same selection add
// together (e.g. 1-1-1-1-5-5 = 1,000 + 100 = 1,100). Six-die special
// combinations (straight, three pairs, two triplets) score the larger of the
// special value and the per-face total.
//
// A subset of a roll can be kept only when every selected die takes part in
// scoring: face 1 or 5 always scores; a face 2/3/4/6 needs at least three of
// that face; or the six selected dice form a straight / three pairs / two
// triplets. Lone 2s, 3s, 4s or 6s cannot be kept on their own.
//
// TURN FLOW / PHASES
//   phase 'roll'   : no dice are waiting to be chosen. Legal moves are
//                    { type:'roll' } (roll all six dice). At the start of a
//                    turn turnScore is 0 and banking is illegal; after hot
//                    dice turnScore > 0 and { type:'bank' } is also legal.
//   phase 'choose' : the current roll is active (unkept dice). Legal moves are
//                    every scoring non-empty subset of active indices as
//                    { type:'roll', keep:[indices] } plus { type:'bank' }.
//                    A roll-with-keep adds scoreDice(kept faces) to turnScore,
//                    keeps those indices, and rolls only the remaining active
//                    dice. If the rerolled active dice contain no scoring dice
//                    at all, the turn farkles: all turnScore is lost and the
//                    turn passes. If keeping leaves no active dice, hot dice
//                    triggers: all six dice are released again (kept reset),
//                    phase returns to 'roll' with turnScore banked so far.
//                    Banking in 'choose' adds turnScore plus the best score of
//                    the active roll (scoreDice of the active faces), then
//                    passes the turn (or wins immediately at target).
//   phase 'finished': game over; legalMoves returns [].
//
// Kept dice from earlier keeps are set aside and never recombine with later
// rolls. The very first roll of a turn rolls all six dice.
//
// SEED / RNG
//   state.seed is a uint32; state.rngState advances deterministically with
//   mulberry32 on every die rolled. Same seed + same moves => same dice.
//
// STATE
//   game, round, turn (0|1), status ('playing'|'finished'), winner (null|0|1),
//   winnerLabel (null|string), moveCount, target, seed, rngState,
//   dice[6] (0 = not rolled / released after hot dice), kept[6] booleans
//   (true = set aside from an earlier keep), phase ('roll'|'choose'|'finished'),
//   rolls (rolls this turn), turnScore (points set aside so far this turn),
//   scores[2], winner, lastRoll (array|null snapshot), lastEvent
//   ('roll'|'farkle'|'hotDice'|'bank'|null), lastBank (number|null),
//   lastMove (object|null).

export const GAME_ID = 'farkle';
export const DICE_COUNT = 6;
export const DEFAULT_TARGET = 10000;
export const SEAT_NAMES = Object.freeze(['South', 'Guest']);
export const SEAT_WIN_LABELS = Object.freeze(['South wins', 'Guest wins']);
export const PHASES = Object.freeze(['roll', 'choose', 'finished']);

export const SCORING_TABLE = Object.freeze({
  singleOne: 100,
  singleFive: 50,
  threeOnes: 1000,
  threeOthers: 'face * 100',
  fourOfAKind: 1000,
  fiveOfAKind: 2000,
  sixOfAKind: 3000,
  straight: 1500,
  threePairs: 1500,
  twoTriplets: 2500,
  hotDice: 'keep all six dice and roll all six again',
  target: DEFAULT_TARGET
});

export const SCORING_GUIDE = Object.freeze([
  { label: 'Single 1', points: 100 },
  { label: 'Single 5', points: 50 },
  { label: 'Three 1s', points: 1000 },
  { label: 'Three 2s-6s', points: 'face x 100' },
  { label: 'Four of a kind', points: 1000 },
  { label: 'Five of a kind', points: 2000 },
  { label: 'Six of a kind', points: 3000 },
  { label: 'Straight 1-6', points: 1500 },
  { label: 'Three pairs', points: 1500 },
  { label: 'Two triplets', points: 2500 }
]);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validateDie(die) {
  if (!isInt(die) || die < 1 || die > 6) {
    throw new Error(`Invalid die face: ${JSON.stringify(die)} (expected integer 1..6)`);
  }
}

function validateDiceArray(dice, { allowEmpty = true, max = DICE_COUNT } = {}) {
  if (!Array.isArray(dice)) {
    throw new Error('Invalid dice: expected an array of faces 1..6');
  }
  if (!allowEmpty && dice.length === 0) {
    throw new Error('Invalid dice: expected at least one die');
  }
  if (dice.length > max) {
    throw new Error(`Invalid dice: expected at most ${max} dice, got ${dice.length}`);
  }
  for (const die of dice) validateDie(die);
}

function diceCounts(dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const die of dice) counts[die] += 1;
  return counts;
}

function isStraightValues(dice) {
  if (dice.length !== 6) return false;
  const seen = new Set(dice);
  if (seen.size !== 6) return false;
  for (let face = 1; face <= 6; face += 1) {
    if (!seen.has(face)) return false;
  }
  return true;
}

function isThreePairsCounts(counts) {
  let pairs = 0;
  for (let face = 1; face <= 6; face += 1) {
    if (counts[face] === 2) pairs += 1;
    else if (counts[face] !== 0) return false;
  }
  return pairs === 3;
}

function isTwoTripletsCounts(counts) {
  let triplets = 0;
  for (let face = 1; face <= 6; face += 1) {
    if (counts[face] === 3) triplets += 1;
    else if (counts[face] !== 0) return false;
  }
  return triplets === 2;
}

function specialCombination(dice) {
  if (dice.length !== 6) return null;
  const counts = diceCounts(dice);
  if (isStraightValues(dice)) return { type: 'straight', score: 1500 };
  if (isThreePairsCounts(counts)) return { type: 'threePairs', score: 1500 };
  if (isTwoTripletsCounts(counts)) return { type: 'twoTriplets', score: 2500 };
  return null;
}

function groupValue(face, count) {
  if (count <= 0) return 0;
  if (face === 1) {
    return [0, 100, 200, 1000, 1000, 2000, 3000][count] || 0;
  }
  if (face === 5) {
    return [0, 50, 100, 500, 1000, 2000, 3000][count] || 0;
  }
  if (count === 1 || count === 2) return 0;
  if (count === 3) return face * 100;
  if (count === 4) return 1000;
  if (count === 5) return 2000;
  if (count === 6) return 3000;
  return 0;
}

// Score exactly these dice (any length 0..6) using the documented table.
export function scoreDice(dice) {
  validateDiceArray(dice, { allowEmpty: true, max: DICE_COUNT });
  if (dice.length === 0) return 0;
  const counts = diceCounts(dice);
  let additive = 0;
  for (let face = 1; face <= 6; face += 1) {
    additive += groupValue(face, counts[face]);
  }
  const special = specialCombination(dice);
  return special ? Math.max(additive, special.score) : additive;
}

// True when this exact subset is a legal "scoring dice" selection to keep or
// bank: it must score, and every die must participate in a scoring group or
// six-die special combination (no lone 2/3/4/6 riders).
export function isScoringSelection(dice) {
  validateDiceArray(dice, { allowEmpty: true, max: DICE_COUNT });
  if (dice.length === 0) return false;
  if (scoreDice(dice) <= 0) return false;
  if (specialCombination(dice)) return true;
  const counts = diceCounts(dice);
  for (let face = 1; face <= 6; face += 1) {
    const count = counts[face];
    if (count === 0) continue;
    if (face === 1 || face === 5) continue;
    if (count < 3) return false;
  }
  return true;
}

// All index subsets (sorted ascending, deterministically ordered) of `dice`
// that form a legal scoring selection. At most 63 subsets for six dice.
export function scoringSelections(dice) {
  validateDiceArray(dice, { allowEmpty: true, max: DICE_COUNT });
  const n = dice.length;
  if (n === 0) return [];
  const out = [];
  const limit = 1 << n;
  for (let mask = 1; mask < limit; mask += 1) {
    const indices = [];
    const values = [];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) {
        indices.push(i);
        values.push(dice[i]);
      }
    }
    if (isScoringSelection(values)) out.push({ indices, score: scoreDice(values) });
  }
  return out;
}

export function activeIndices(state) {
  if (!state || !Array.isArray(state.kept)) return [];
  const out = [];
  for (let i = 0; i < DICE_COUNT; i += 1) {
    if (!state.kept[i]) out.push(i);
  }
  return out;
}

export function activeDice(state) {
  if (!state || !Array.isArray(state.dice) || !Array.isArray(state.kept)) return [];
  const values = [];
  for (let i = 0; i < DICE_COUNT; i += 1) {
    if (!state.kept[i]) values.push(state.dice[i]);
  }
  return values;
}

// Points the current seat would add to its total by banking right now.
// 0 means banking is not legal / not possible in this phase.
export function bankableScore(state) {
  if (!state || typeof state !== 'object' || state.status !== 'playing') return 0;
  if (state.phase === 'choose') {
    const active = activeDice(state);
    if (active.some((die) => !isInt(die) || die < 1 || die > 6)) return 0;
    return (state.turnScore || 0) + scoreDice(active);
  }
  if (state.phase === 'roll' && isInt(state.turnScore) && state.turnScore > 0) {
    return state.turnScore;
  }
  return 0;
}

export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.floor(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

function resolveCreateOptions(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('createState options must be an object');
  }
  let seed;
  if (options.seed === undefined) {
    seed = normalizeSeed(undefined);
  } else if (
    (typeof options.seed === 'number' && Number.isFinite(options.seed)) ||
    (typeof options.seed === 'string' && options.seed.length > 0)
  ) {
    seed = normalizeSeed(options.seed);
  } else {
    throw new Error(`Invalid seed: ${JSON.stringify(options.seed)} (expected a number or non-empty string)`);
  }

  let target = DEFAULT_TARGET;
  if (options.target !== undefined) {
    if (!isInt(options.target) || options.target <= 0) {
      throw new Error(`Invalid target: ${JSON.stringify(options.target)} (expected a positive integer)`);
    }
    target = options.target;
  }
  return { seed, target };
}

// Mulberry32 step: returns next state and float in [0, 1).
function nextRandom(rngState) {
  const nextState = ((rngState >>> 0) + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { rngState: nextState, value };
}

function rollDice(rngState, count) {
  let state = rngState >>> 0;
  const values = [];
  for (let i = 0; i < count; i += 1) {
    const next = nextRandom(state);
    state = next.rngState;
    values.push(1 + Math.floor(next.value * 6));
  }
  return { rngState: state, values };
}

function zeroDice() {
  return new Array(DICE_COUNT).fill(0);
}

function falseKept() {
  return new Array(DICE_COUNT).fill(false);
}

function validateStateShape(state) {
  if (!state || typeof state !== 'object') return false;
  if (!Array.isArray(state.dice) || state.dice.length !== DICE_COUNT) return false;
  if (!Array.isArray(state.kept) || state.kept.length !== DICE_COUNT) return false;
  if (!Array.isArray(state.scores) || state.scores.length !== 2) return false;
  if (state.turn !== 0 && state.turn !== 1) return false;
  if (state.status !== 'playing' && state.status !== 'finished') return false;
  if (!PHASES.includes(state.phase)) return false;
  if (!isInt(state.rngState)) return false;
  if (!isInt(state.target) || state.target <= 0) return false;
  if (!isInt(state.turnScore) || state.turnScore < 0) return false;
  return true;
}

function canonicalKeptIndices(keep) {
  if (!Array.isArray(keep) || keep.length === 0) {
    throw new Error('Rolling after a roll requires a non-empty keep array of scoring die indices');
  }
  const seen = new Set();
  const sorted = [];
  for (const raw of keep) {
    if (!isInt(raw) || raw < 0 || raw >= DICE_COUNT) {
      throw new Error(`Invalid keep index: ${JSON.stringify(raw)} (expected integer 0..${DICE_COUNT - 1})`);
    }
    if (seen.has(raw)) {
      throw new Error(`Duplicate keep index: ${raw}`);
    }
    seen.add(raw);
    sorted.push(raw);
  }
  sorted.sort((a, b) => a - b);
  return sorted;
}

function legalMovesForState(state) {
  if (!validateStateShape(state) || state.status !== 'playing') return [];
  const moves = [];
  if (state.phase === 'roll') {
    moves.push({ type: 'roll' });
    if (state.turnScore > 0) moves.push({ type: 'bank' });
    return moves;
  }
  if (state.phase === 'choose') {
    const active = [];
    for (let i = 0; i < DICE_COUNT; i += 1) {
      if (!state.kept[i]) active.push(i);
    }
    const activeValues = active.map((i) => state.dice[i]);
    const selections = scoringSelections(activeValues);
    for (const selection of selections) {
      const keep = selection.indices.map((local) => active[local]);
      keep.sort((a, b) => a - b);
      moves.push({ type: 'roll', keep });
    }
    moves.push({ type: 'bank' });
  }
  return moves;
}

function applyRollFromReady(state) {
  const seat = state.turn;
  const roll = rollDice(state.rngState, DICE_COUNT);
  const dice = roll.values;
  const rollSnapshot = dice.slice();
  const base = {
    ...state,
    rngState: roll.rngState,
    rolls: (state.rolls || 0) + 1,
    lastRoll: rollSnapshot,
    lastBank: null,
    lastMove: { type: 'roll' },
    moveCount: (state.moveCount || 0) + 1
  };
  if (scoreDice(dice) <= 0) {
    // Farkle: all points accumulated this turn are lost and the turn passes.
    return {
      ...base,
      dice: zeroDice(),
      kept: falseKept(),
      phase: 'roll',
      turn: 1 - seat,
      turnScore: 0,
      rolls: 0,
      lastEvent: 'farkle',
      lastBank: null
    };
  }
  return {
    ...base,
    dice,
    kept: falseKept(),
    phase: 'choose',
    lastEvent: 'roll'
  };
}

function applyRollWithKeep(state, rawKeep) {
  const keep = canonicalKeptIndices(rawKeep);
  for (const index of keep) {
    if (state.kept[index]) {
      throw new Error(`Die ${index} is already kept; keep only active dice`);
    }
  }
  const selectedValues = keep.map((index) => state.dice[index]);
  if (!isScoringSelection(selectedValues)) {
    throw new Error('Keep must be a scoring selection of dice');
  }
  const seat = state.turn;
  const keepScore = scoreDice(selectedValues);
  const turnScore = state.turnScore + keepScore;
  const kept = state.kept.slice();
  for (const index of keep) kept[index] = true;
  const remaining = [];
  for (let i = 0; i < DICE_COUNT; i += 1) {
    if (!kept[i]) remaining.push(i);
  }
  const snapshot = state.dice.slice();
  const moveCount = (state.moveCount || 0) + 1;
  const lastMove = { type: 'roll', keep: keep.slice() };

  if (remaining.length === 0) {
    // Hot dice: all six dice are scoring/kept, release all six and let the
    // player either bank the accumulated turn score or roll all six again.
    return {
      ...state,
      dice: zeroDice(),
      kept: falseKept(),
      phase: 'roll',
      turnScore,
      rolls: 0,
      lastEvent: 'hotDice',
      lastRoll: snapshot,
      lastBank: null,
      lastMove,
      moveCount
    };
  }

  const roll = rollDice(state.rngState, remaining.length);
  const dice = state.dice.slice();
  remaining.forEach((dieIndex, i) => {
    dice[dieIndex] = roll.values[i];
  });
  const activeValues = remaining.map((index) => dice[index]);
  const rollSnapshot = dice.slice();
  const base = {
    ...state,
    dice,
    kept,
    turnScore,
    rngState: roll.rngState,
    rolls: (state.rolls || 0) + 1,
    lastEvent: 'roll',
    lastRoll: rollSnapshot,
    lastBank: null,
    lastMove,
    moveCount
  };

  if (scoreDice(activeValues) <= 0) {
    // Farkle on the reroll: lose everything accumulated this turn.
    return {
      ...base,
      dice: zeroDice(),
      kept: falseKept(),
      phase: 'roll',
      turn: 1 - seat,
      turnScore: 0,
      rolls: 0,
      lastEvent: 'farkle'
    };
  }
  return {
    ...base,
    phase: 'choose'
  };
}

function applyBank(state) {
  const seat = state.turn;
  let amount;
  if (state.phase === 'choose') {
    const active = activeDice(state);
    if (active.some((die) => !isInt(die) || die < 1 || die > 6)) {
      throw new Error('Cannot bank: active dice are invalid');
    }
    const activeScore = scoreDice(active);
    if (activeScore <= 0) {
      throw new Error('Cannot bank: active roll has no scoring dice');
    }
    amount = state.turnScore + activeScore;
  } else if (state.phase === 'roll') {
    if (state.turnScore <= 0) {
      throw new Error('Roll at least once before banking');
    }
    amount = state.turnScore;
  } else {
    throw new Error('Cannot bank in the current phase');
  }

  const scores = state.scores.slice();
  scores[seat] += amount;
  const lastRoll = Array.isArray(state.lastRoll) ? state.lastRoll.slice() : null;
  const base = {
    ...state,
    scores,
    dice: zeroDice(),
    kept: falseKept(),
    turnScore: 0,
    rolls: 0,
    lastEvent: 'bank',
    lastBank: amount,
    lastRoll,
    lastMove: { type: 'bank' },
    moveCount: (state.moveCount || 0) + 1
  };

  if (scores[seat] >= state.target) {
    return {
      ...base,
      phase: 'finished',
      status: 'finished',
      winner: seat,
      winnerLabel: SEAT_WIN_LABELS[seat]
    };
  }
  return {
    ...base,
    phase: 'roll',
    turn: 1 - seat
  };
}

export const farkle = {
  id: GAME_ID,
  name: 'Farkle',
  DEFAULT_TARGET,
  SCORING_TABLE,
  SCORING_GUIDE,
  SEAT_NAMES,

  createState(round = 1, options = {}) {
    const { seed, target } = resolveCreateOptions(options);
    return {
      game: GAME_ID,
      round,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      moveCount: 0,
      target,
      seed,
      rngState: seed,
      dice: zeroDice(),
      kept: falseKept(),
      phase: 'roll',
      rolls: 0,
      turnScore: 0,
      scores: [0, 0],
      lastRoll: null,
      lastEvent: null,
      lastBank: null,
      lastMove: null
    };
  },

  legalMoves(state) {
    return legalMovesForState(state);
  },

  applyMove(state, move, seatIndex) {
    if (!validateStateShape(state)) {
      throw new Error('Invalid farkle state');
    }
    if (state.status !== 'playing' || state.phase === 'finished') {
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
      if (state.phase === 'roll') {
        if (move.keep !== undefined) {
          if (!Array.isArray(move.keep) || move.keep.length > 0) {
            throw new Error('No dice are awaiting a keep selection; roll all six dice');
          }
        }
        return applyRollFromReady(state);
      }
      if (state.phase === 'choose') {
        return applyRollWithKeep(state, move.keep);
      }
      throw new Error('Cannot roll in the current phase');
    }
    if (move.type === 'bank') {
      return applyBank(state);
    }
    throw new Error(`Unknown move type: ${JSON.stringify(move.type)}`);
  }
};

export default farkle;
