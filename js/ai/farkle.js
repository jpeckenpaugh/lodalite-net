// Farkle AI — pure, DOM-free, never throws. Returns one of the exact legal
// move objects supplied in `legal` (or null when there is no move).
//
// chooseMove(engine, state, level, seat, legal)
//
// - easy:    loose/random. Sometimes banks on a whim, otherwise rolls or picks
//            a random legal scoring keep subset.
// - regular: deterministic expected-value heuristic with one reroll of
//            lookahead. Scores every legal keep option (grouped by gained
//            points and number of dice rerolled) and compares continuing with
//            banking, using a race-aware "bank wins immediately at target"
//            utility.
// - pro:     same expected-value model with two rerolls of lookahead, exact
//            dice outcome distributions and a deterministic node budget so
//            decisions stay fast (<150ms typical). Falls back to the one-ply
//            closed-form expectation when the budget is exhausted.
//
// Roll evaluation enumerates dice-count distributions (not 6^m sequences):
// for m dice there are C(m+5,5) <= 462 multisets with multinomial
// probabilities. A farkle outcome is worth 0 (turn score lost); any scoring
// outcome invokes the choose/bank decision. All reasoning is deterministic
// and uses only public game state.

import { randomChoice, normalizeDifficulty } from './util.js';
import {
  DICE_COUNT,
  scoreDice,
  scoringSelections,
  activeDice as engineActiveDice
} from '../games/farkle.js';

const WIN_BONUS = 1e6;
const FACTORIAL = [1, 1, 2, 6, 24, 120, 720];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validDie(value) {
  return isInt(value) && value >= 1 && value <= 6;
}

// ---------------------------------------------------------------------------
// Dice outcome distributions (sorted face multisets + multinomial weights).
// ---------------------------------------------------------------------------

function buildOutcomes() {
  const outcomes = [[]]; // index 0 unused
  for (let m = 1; m <= DICE_COUNT; m += 1) {
    const list = [];
    const counts = [0, 0, 0, 0, 0, 0];
    const denom = Math.pow(6, m);
    const visit = (face, remaining, waysProduct) => {
      if (face === 5) {
        counts[5] = remaining;
        let ways = FACTORIAL[m] / FACTORIAL[remaining];
        for (let f = 0; f < 5; f += 1) ways /= FACTORIAL[counts[f]];
        // waysProduct is not needed with factorial recomputation; kept for clarity.
        void waysProduct;
        const dice = [];
        for (let f = 0; f < 6; f += 1) {
          for (let c = 0; c < counts[f]; c += 1) dice.push(f + 1);
        }
        list.push({
          dice,
          score: scoreDice(dice),
          prob: ways / denom
        });
        counts[5] = 0;
        return;
      }
      for (let c = 0; c <= remaining; c += 1) {
        counts[face] = c;
        visit(face + 1, remaining - c, waysProduct);
      }
      counts[face] = 0;
    };
    visit(0, m, 1);
    outcomes.push(list);
  }
  return outcomes;
}

const OUTCOMES = buildOutcomes();

// Aggregate score -> probability for the closed-form "roll m dice, then bank
// if it scores" fallback / one-ply terminal value.
const SCORE_DIST = [null];
for (let m = 1; m <= DICE_COUNT; m += 1) {
  const map = new Map();
  for (const outcome of OUTCOMES[m]) {
    map.set(outcome.score, (map.get(outcome.score) || 0) + outcome.prob);
  }
  SCORE_DIST.push([...map.entries()].map(([score, prob]) => ({ score, prob })));
}

// ---------------------------------------------------------------------------
// Unique keep options for a set of active dice: only (points gained, dice
// rerolled) matter for expected value since held dice never recombine.
// ---------------------------------------------------------------------------

const KEEP_OPTION_CACHE = new Map();

function sortedKey(dice) {
  return dice.slice().sort((a, b) => a - b).join(',');
}

function keepOptionsFor(dice) {
  const key = sortedKey(dice);
  const cached = KEEP_OPTION_CACHE.get(key);
  if (cached) return cached;
  const n = dice.length;
  const seen = new Set();
  const options = [];
  for (const selection of scoringSelections(dice)) {
    const remaining = n - selection.indices.length;
    const gain = selection.score;
    const optionKey = `${gain}|${remaining}`;
    if (seen.has(optionKey)) continue;
    seen.add(optionKey);
    options.push({ gain, remaining });
  }
  // Prefer higher immediate gain, then fewer dice left, for deterministic ties.
  options.sort((a, b) => b.gain - a.gain || a.remaining - b.remaining);
  KEEP_OPTION_CACHE.set(key, options);
  return options;
}

// ---------------------------------------------------------------------------
// Bounded expected-value evaluator.
// ---------------------------------------------------------------------------

function createEvaluator(gap, budget) {
  let nodes = 0;
  const rollCache = new Map();
  const chooseCache = new Map();

  const bankUtility = (amount) => (amount >= gap ? WIN_BONUS + amount : amount);

  const overBudget = () => nodes > budget;

  // Roll m fresh dice, then bank immediately if the roll scores anything.
  function rollBase(T, m) {
    if (m <= 0) return bankUtility(T);
    const dist = SCORE_DIST[m];
    if (!dist) return bankUtility(T);
    let total = 0;
    for (const entry of dist) {
      if (entry.score <= 0) continue; // farkle: lose T
      total += entry.prob * bankUtility(T + entry.score);
    }
    return total;
  }

  function chooseValue(T, activeDice, depth) {
    const bankAmount = T + scoreDice(activeDice);
    if (bankAmount >= gap) return WIN_BONUS + bankAmount;
    if (depth <= 0 || overBudget()) return bankAmount;
    const key = `${T}|${sortedKey(activeDice)}|${depth}`;
    const cached = chooseCache.get(key);
    if (cached !== undefined) return cached;
    let best = bankAmount;
    const options = keepOptionsFor(activeDice);
    for (const option of options) {
      nodes += 1;
      const T2 = T + option.gain;
      let value;
      if (option.remaining === 0) {
        // Hot dice: either bank T2 now or roll all six fresh.
        value =
          T2 >= gap ? WIN_BONUS + T2 : Math.max(T2, rollOutcome(T2, DICE_COUNT, depth - 1));
      } else {
        value = rollOutcome(T2, option.remaining, depth - 1);
      }
      if (value > best) best = value;
      if (overBudget()) break;
    }
    chooseCache.set(key, best);
    return best;
  }

  function rollOutcome(T, m, depth) {
    if (m <= 0) return bankUtility(T);
    if (depth <= 0) return rollBase(T, m);
    if (overBudget()) return rollBase(T, m);
    const key = `${T}|${m}|${depth}`;
    const cached = rollCache.get(key);
    if (cached !== undefined) return cached;
    const outcomes = OUTCOMES[m];
    let total = 0;
    for (const outcome of outcomes) {
      nodes += 1;
      if (overBudget()) return rollBase(T, m);
      if (outcome.score <= 0) continue; // farkle: lose T
      total += outcome.prob * chooseValue(T, outcome.dice, depth);
    }
    rollCache.set(key, total);
    return total;
  }

  return { chooseValue, rollOutcome, rollBase, bankUtility };
}

// ---------------------------------------------------------------------------
// State helpers.
// ---------------------------------------------------------------------------

function stateDice(state) {
  if (!state || !Array.isArray(state.dice) || state.dice.length !== DICE_COUNT) return null;
  if (!state.dice.every(validDie)) return null;
  return state.dice.slice();
}

function stateKept(state) {
  if (state && Array.isArray(state.kept) && state.kept.length === DICE_COUNT) {
    return state.kept.map(Boolean);
  }
  return new Array(DICE_COUNT).fill(false);
}

function computeActiveDice(state) {
  const dice = stateDice(state);
  if (!dice) return [];
  const kept = stateKept(state);
  const active = [];
  for (let i = 0; i < DICE_COUNT; i += 1) {
    if (!kept[i]) active.push(dice[i]);
  }
  return active;
}

function keepGainAndRemaining(state, move, activeCount) {
  if (!Array.isArray(move.keep) || move.keep.length === 0) return null;
  const dice = stateDice(state);
  if (!dice) return null;
  const kept = stateKept(state);
  const values = [];
  const seen = new Set();
  for (const index of move.keep) {
    if (!isInt(index) || index < 0 || index >= DICE_COUNT) return null;
    if (seen.has(index) || kept[index]) return null;
    seen.add(index);
    const die = dice[index];
    if (!validDie(die)) return null;
    values.push(die);
  }
  if (values.length > activeCount) return null;
  const gain = scoreDice(values);
  if (gain <= 0) return null;
  return { gain, remaining: activeCount - values.length };
}

// ---------------------------------------------------------------------------
// Difficulty policies.
// ---------------------------------------------------------------------------

function chooseEasy(legal, state, seat, phase) {
  const rollPlain = legal.find(
    (move) => move.type === 'roll' && (!move.keep || move.keep.length === 0)
  );
  const bankMove = legal.find((move) => move.type === 'bank') || null;
  if (phase === 'roll') {
    if (bankMove && Math.random() < 0.5) return bankMove;
    return rollPlain || randomChoice(legal);
  }
  // phase choose
  const rollMoves = legal.filter(
    (move) => move.type === 'roll' && Array.isArray(move.keep) && move.keep.length > 0
  );
  if (bankMove && Math.random() < 0.3) return bankMove;
  if (rollMoves.length > 0) return randomChoice(rollMoves);
  return bankMove || randomChoice(legal);
}

function chooseEvaluated(legal, state, seat, phase, level) {
  const target = isInt(state.target) && state.target > 0 ? state.target : 10000;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const myScore = isInt(scores[seat]) ? scores[seat] : 0;
  const gap = Math.max(1, target - myScore);
  const turnScore = isInt(state.turnScore) && state.turnScore >= 0 ? state.turnScore : 0;
  const depth = level === 'pro' ? 2 : 1;
  const budget = level === 'pro' ? 24000 : 4000;
  const evaluator = createEvaluator(gap, budget);

  const bankMove = legal.find((move) => move.type === 'bank') || null;
  const rollPlain = legal.find(
    (move) => move.type === 'roll' && (!move.keep || move.keep.length === 0)
  );

  if (phase === 'roll') {
    if (!rollPlain && !bankMove) return null;
    if (!bankMove) return rollPlain;
    if (turnScore >= gap) return bankMove;
    if (!rollPlain) return bankMove;
    if (turnScore <= 0) return rollPlain;
    const rollValue = evaluator.rollOutcome(turnScore, DICE_COUNT, depth);
    return rollValue > turnScore + 1e-9 ? rollPlain : bankMove;
  }

  // phase 'choose'
  const activeDice = computeActiveDice(state);
  if (activeDice.length === 0 || !activeDice.every(validDie)) {
    return bankMove || randomChoice(legal) || legal[0];
  }
  const bankAmount = turnScore + scoreDice(activeDice);
  if (bankMove && bankAmount >= gap) return bankMove;

  // Group legal keep moves by their (gain, remaining) value signature.
  const groups = new Map();
  for (const move of legal) {
    if (!move || move.type !== 'roll' || !Array.isArray(move.keep) || move.keep.length === 0) {
      continue;
    }
    const signature = keepGainAndRemaining(state, move, activeDice.length);
    if (!signature) continue;
    const key = `${signature.gain}|${signature.remaining}`;
    if (!groups.has(key)) groups.set(key, { ...signature, move });
  }
  if (groups.size === 0) return bankMove || randomChoice(legal) || legal[0];

  const bankValue = bankAmount;
  let bestValue = bankMove ? bankValue : -Infinity;
  let bestMove = bankMove;
  let bestKey = '';

  // Sort group keys for deterministic tie handling (higher gain first, then
  // fewer dice rerolled).
  const entries = [...groups.entries()].sort((a, b) => {
    if (b[1].gain !== a[1].gain) return b[1].gain - a[1].gain;
    return a[1].remaining - b[1].remaining;
  });

  for (const [key, entry] of entries) {
    const T2 = turnScore + entry.gain;
    let value;
    if (entry.remaining === 0) {
      value =
        T2 >= gap ? WIN_BONUS + T2 : Math.max(T2, evaluator.rollOutcome(T2, DICE_COUNT, depth - 1));
    } else {
      value = evaluator.rollOutcome(T2, entry.remaining, depth - 1);
    }
    if (
      value > bestValue + 1e-9 ||
      (Math.abs(value - bestValue) <= 1e-9 && (!bestMove || (bestKey && key < bestKey)))
    ) {
      bestValue = value;
      bestMove = entry.move;
      bestKey = key;
    }
  }
  if (bestMove && legal.includes(bestMove)) return bestMove;
  return bankMove || entries[0][1].move || randomChoice(legal);
}

export function chooseFarkleMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') return null;

    const isKnownMove = (move) =>
      move &&
      typeof move === 'object' &&
      (move.type === 'roll' || move.type === 'bank');
    let moves = Array.isArray(legal) ? legal.filter(isKnownMove) : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      try {
        const generated = engine.legalMoves(state);
        if (Array.isArray(generated)) moves = generated.filter(isKnownMove);
      } catch {
        moves = [];
      }
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    const turn = state.turn === 0 || state.turn === 1 ? state.turn : null;
    if (turn !== null && playSeat !== turn) return null;

    const difficulty = normalizeDifficulty(level);

    let phase;
    if (state.phase === 'roll' || state.phase === 'choose') {
      phase = state.phase;
    } else {
      const hasKeepMove = moves.some(
        (move) => move.type === 'roll' && Array.isArray(move.keep) && move.keep.length > 0
      );
      phase = hasKeepMove ? 'choose' : 'roll';
    }

    // Hot-dice/ready state has a plain roll move; choose state only has keep
    // rolls plus bank. Defensive fallback if legal shape disagrees with phase.
    const hasPlainRoll = moves.some(
      (move) => move.type === 'roll' && (!move.keep || move.keep.length === 0)
    );
    if (phase === 'roll' && !hasPlainRoll) {
      phase = 'choose';
    }

    let chosen = null;
    if (difficulty === 'easy') {
      chosen = chooseEasy(moves, state, playSeat, phase);
    } else {
      chosen = chooseEvaluated(moves, state, playSeat, phase, difficulty);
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
  return chooseFarkleMove(engine, state, level, seat, legal);
}

export default chooseMove;
