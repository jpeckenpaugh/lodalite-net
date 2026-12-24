// Yacht AI — pure, DOM-free, never throws. Returns one of the exact legal
// move objects supplied in `legal` (or null when there is no move).
//
// chooseMove(engine, state, level, seat, legal)
//
// - easy:    loose/random. Rerolls loosely, may keep one random die, and
//            usually scores a random unused category (sometimes the best one).
// - regular: simple expected-value heuristic. Evaluates every unused category
//            with a small deterministic rollout (hold obvious patterns, reroll
//            the rest), keeps useful dice, and scores the best expected value.
// - pro:     same expected-value model with more samples and a small nudge
//            toward completing the upper-section bonus when it is in reach.
//
// All rollouts use a deterministic mulberry32 stream seeded from the state,
// dice, remaining rolls and category, never Math.random (except easy ties and
// final fallbacks), so a position chosen twice gives the same move.

import { randomChoice } from './util.js';
import {
  CATEGORIES,
  UPPER_CATEGORIES,
  categoryScore,
  normalizeCategory,
  upperSubtotal
} from '../games/yacht.js';

const DICE_COUNT = 5;
const MAX_ROLLS = 3;
const UPPER_SET = new Set(UPPER_CATEGORIES);
const CATEGORY_INDEX = new Map(CATEGORIES.map((category, index) => [category, index]));

// When two categories are equally attractive (or when throwing away a zero),
// sacrifice the least useful categories first.
const SACRIFICE_ORDER = [
  'ones',
  'twos',
  'chance',
  'threes',
  'fours',
  'fives',
  'sixes',
  'threeOfAKind',
  'fourOfAKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'yacht'
];
const SACRIFICE_RANK = new Map(SACRIFICE_ORDER.map((category, index) => [category, index]));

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

function safeScore(category, dice) {
  try {
    return categoryScore(category, dice);
  } catch {
    return 0;
  }
}

function diceFromState(state) {
  const dice = state && Array.isArray(state.dice) ? state.dice : null;
  if (!dice || dice.length !== DICE_COUNT) return null;
  for (const die of dice) {
    if (!isInt(die) || die < 1 || die > 6) return null;
  }
  return dice.slice();
}

function heldFromState(state) {
  if (state && Array.isArray(state.held) && state.held.length === DICE_COUNT) {
    return state.held.map(Boolean);
  }
  return new Array(DICE_COUNT).fill(false);
}

function faceCounts(dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const die of dice) counts[die] += 1;
  return counts;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulationSeed(state, dice, rollsLeft, salt) {
  let hash =
    ((state && isInt(state.seed) ? state.seed : 1) ^
      Math.imul((state && isInt(state.rngState) ? state.rngState : 1) || 1, 0x9e3779b1) ^
      Math.imul((rollsLeft + 1) | 0, 0x85ebca6b) ^
      Math.imul((salt + 1) | 0, 0xc2b2ae35)) >>>
    0;
  for (const die of dice) {
    hash = Math.imul(hash ^ die, 0x01000193) >>> 0;
  }
  return hash || 0x9e3779b9;
}

// Which dice should be kept when chasing a single target category.
function holdFor(category, dice) {
  const mask = new Array(DICE_COUNT).fill(false);
  const counts = faceCounts(dice);

  if (Object.prototype.hasOwnProperty.call(UPPER_FACE, category)) {
    const face = UPPER_FACE[category];
    for (let i = 0; i < DICE_COUNT; i += 1) {
      if (dice[i] === face) mask[i] = true;
    }
    return mask;
  }

  if (category === 'threeOfAKind' || category === 'fourOfAKind' || category === 'yacht') {
    let bestFace = 1;
    let bestCount = 0;
    for (let face = 1; face <= 6; face += 1) {
      if (counts[face] >= bestCount) {
        bestCount = counts[face];
        bestFace = face;
      }
    }
    for (let i = 0; i < DICE_COUNT; i += 1) {
      if (dice[i] === bestFace) mask[i] = true;
    }
    return mask;
  }

  if (category === 'fullHouse') {
    const faces = [1, 2, 3, 4, 5, 6].sort(
      (a, b) => counts[b] - counts[a] || b - a
    );
    const faceA = faces[0];
    const faceB = faces[1];
    const countA = counts[faceA];
    const countB = counts[faceB];
    if (countA <= 1) return mask; // all distinct: reroll everything
    const keepA = Math.min(countA, 3);
    const keepB = countA >= 5 ? 0 : Math.min(countB, 2);
    let usedA = 0;
    let usedB = 0;
    for (let i = 0; i < DICE_COUNT; i += 1) {
      if (dice[i] === faceA && usedA < keepA) {
        mask[i] = true;
        usedA += 1;
      } else if (dice[i] === faceB && usedB < keepB) {
        mask[i] = true;
        usedB += 1;
      }
    }
    return mask;
  }

  if (category === 'smallStraight' || category === 'largeStraight') {
    const starts = category === 'smallStraight' ? [1, 2, 3] : [1, 2];
    const span = category === 'smallStraight' ? 4 : 5;
    let bestStart = starts[0];
    let bestPresent = -1;
    for (const start of starts) {
      let present = 0;
      for (let face = start; face < start + span; face += 1) {
        if (counts[face] > 0) present += 1;
      }
      if (present > bestPresent) {
        bestPresent = present;
        bestStart = start;
      }
    }
    const used = new Set();
    for (let i = 0; i < DICE_COUNT; i += 1) {
      const die = dice[i];
      if (die >= bestStart && die < bestStart + span && !used.has(die)) {
        mask[i] = true;
        used.add(die);
      }
    }
    return mask;
  }

  if (category === 'chance') {
    for (let i = 0; i < DICE_COUNT; i += 1) {
      if (dice[i] >= 4) mask[i] = true;
    }
    return mask;
  }

  return mask;
}

function simulateExpectedValue(category, dice, rollsLeft, samples, seed) {
  if (rollsLeft <= 0) return safeScore(category, dice);
  const rng = mulberry32(seed);
  let total = 0;
  for (let sample = 0; sample < samples; sample += 1) {
    const rolled = dice.slice();
    for (let rolls = rollsLeft; rolls > 0; rolls -= 1) {
      const mask = holdFor(category, rolled);
      let rerolled = false;
      for (let i = 0; i < DICE_COUNT; i += 1) {
        if (mask[i]) continue;
        rolled[i] = 1 + Math.floor(rng() * 6);
        rerolled = true;
      }
      if (!rerolled) break;
    }
    total += safeScore(category, rolled);
  }
  return total / samples;
}

function compareOptions(a, b) {
  if (Math.abs(b.ev - a.ev) > 1e-9) return b.ev - a.ev;
  if (b.current !== a.current) return b.current - a.current;
  const rankA = SACRIFICE_RANK.has(a.category) ? SACRIFICE_RANK.get(a.category) : 99;
  const rankB = SACRIFICE_RANK.has(b.category) ? SACRIFICE_RANK.get(b.category) : 99;
  if (rankA !== rankB) return rankA - rankB;
  const idxA = CATEGORY_INDEX.get(a.category) ?? 99;
  const idxB = CATEGORY_INDEX.get(b.category) ?? 99;
  return idxA - idxB;
}

function expectedValueDecision(state, dice, rollsLeft, scoreMoves, level, seat) {
  const card = state && state.scorecards && state.scorecards[seat] ? state.scorecards[seat] : null;
  const upperTotal = card ? upperSubtotal(card) : 0;
  const bonusEarned =
    state && Array.isArray(state.upperBonus) && Number.isFinite(state.upperBonus[seat])
      ? state.upperBonus[seat] > 0
      : upperTotal >= 63;
  const samples = level === 'pro' ? 36 : 14;

  const options = [];
  for (const move of scoreMoves) {
    const category = normalizeCategory(move.category);
    if (!category) continue;
    const current = safeScore(category, dice);
    const seed = simulationSeed(
      state,
      dice,
      rollsLeft,
      CATEGORY_INDEX.get(category) ?? 0
    );
    const cont = simulateExpectedValue(category, dice, rollsLeft, samples, seed);
    let ev = Math.max(current, cont);
    if (level === 'pro' && !bonusEarned && UPPER_SET.has(category)) {
      // Small bonus nudge when the upper section is close to 63.
      ev += Math.min(4, Math.max(0, upperTotal + current - 45) * 0.2);
    }
    options.push({ move, category, current, cont, ev });
  }
  if (options.length === 0) return null;
  options.sort(compareOptions);
  const best = options[0];
  if (rollsLeft <= 0 || best.current >= best.cont - 1e-9) {
    return { action: 'score', move: best.move, category: best.category };
  }
  return {
    action: 'roll',
    category: best.category,
    mask: holdFor(best.category, dice)
  };
}

function pickEasyScore(dice, scoreMoves) {
  if (!Array.isArray(scoreMoves) || scoreMoves.length === 0) return null;
  if (dice && Math.random() < 0.3) {
    let best = null;
    let bestScore = -1;
    for (const move of scoreMoves) {
      const category = normalizeCategory(move.category);
      if (!category) continue;
      const value = safeScore(category, dice);
      if (value > bestScore) {
        bestScore = value;
        best = move;
      }
    }
    if (best) return best;
  }
  return randomChoice(scoreMoves);
}

function chooseEasy(state, moves, rollMove, holdMoves, scoreMoves, dice, rollsLeft) {
  if (scoreMoves.length === 0) {
    return rollMove || randomChoice(moves);
  }
  if (rollMove && rollsLeft > 0) {
    const rollsDone = Math.max(0, MAX_ROLLS - rollsLeft);
    const rerollChance = rollsDone <= 1 ? 0.6 : 0.35;
    if (Math.random() < rerollChance) {
      const held = heldFromState(state);
      const anyHeld = held.some(Boolean);
      if (!anyHeld && holdMoves.length > 0 && Math.random() < 0.4) {
        return randomChoice(holdMoves);
      }
      return rollMove;
    }
  }
  return pickEasyScore(dice, scoreMoves) || randomChoice(scoreMoves) || randomChoice(moves);
}

function chooseEvaluated(state, moves, rollMove, holdMovesByDie, scoreMoves, dice, rollsLeft, level, seat) {
  if (scoreMoves.length === 0) {
    return rollMove || randomChoice(moves);
  }
  if (!dice) {
    return randomChoice(scoreMoves) || randomChoice(moves);
  }
  const decision = expectedValueDecision(state, dice, rollsLeft, scoreMoves, level, seat);
  if (!decision) return randomChoice(scoreMoves) || randomChoice(moves);

  if (decision.action === 'score' || !rollMove || rollsLeft <= 0) {
    return decision.move || randomChoice(scoreMoves) || randomChoice(moves);
  }

  const held = heldFromState(state);
  const mask = Array.isArray(decision.mask) ? decision.mask : new Array(DICE_COUNT).fill(false);
  for (let die = 0; die < DICE_COUNT; die += 1) {
    if (Boolean(held[die]) !== Boolean(mask[die])) {
      const holdMove = holdMovesByDie.get(die);
      if (holdMove) return holdMove;
      break;
    }
  }
  return rollMove;
}

export function chooseYachtMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') return null;

    let moves = Array.isArray(legal)
      ? legal.filter((move) => move && typeof move === 'object' && typeof move.type === 'string')
      : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      try {
        const generated = engine.legalMoves(state);
        if (Array.isArray(generated)) {
          moves = generated.filter(
            (move) => move && typeof move === 'object' && typeof move.type === 'string'
          );
        }
      } catch {
        moves = [];
      }
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    const turn = state.turn === 0 || state.turn === 1 ? state.turn : 0;
    if (playSeat !== turn) return null;

    const difficulty = level === 'easy' || level === 'pro' ? level : 'regular';
    const dice = diceFromState(state);

    const rollMove = moves.find((move) => move.type === 'roll') || null;
    const scoreMoves = [];
    const holdMovesByDie = new Map();
    for (const move of moves) {
      if (move.type === 'score') {
        if (normalizeCategory(move.category)) scoreMoves.push(move);
      } else if (
        move.type === 'hold' &&
        isInt(move.die) &&
        move.die >= 0 &&
        move.die < DICE_COUNT &&
        !holdMovesByDie.has(move.die)
      ) {
        holdMovesByDie.set(move.die, move);
      }
    }
    const holdMoves = [...holdMovesByDie.values()];

    let rollsLeft;
    if (isInt(state.rollsLeft) && state.rollsLeft >= 0 && state.rollsLeft <= MAX_ROLLS) {
      rollsLeft = state.rollsLeft;
    } else if (scoreMoves.length === 0) {
      rollsLeft = MAX_ROLLS;
    } else {
      rollsLeft = rollMove ? 1 : 0;
    }

    let chosen = null;
    if (scoreMoves.length === 0 && !rollMove) {
      chosen = null;
    } else if (difficulty === 'easy') {
      chosen = chooseEasy(state, moves, rollMove, holdMoves, scoreMoves, dice, rollsLeft);
    } else {
      chosen = chooseEvaluated(
        state,
        moves,
        rollMove,
        holdMovesByDie,
        scoreMoves,
        dice,
        rollsLeft,
        difficulty,
        playSeat
      );
    }

    if (chosen && moves.includes(chosen)) return chosen;
    return randomChoice(moves) || moves[0] || null;
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) {
        const fallback = randomChoice(legal);
        if (fallback && typeof fallback === 'object') return fallback;
      }
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseMove(engine, state, level, seat, legal) {
  return chooseYachtMove(engine, state, level, seat, legal);
}

export default chooseMove;
