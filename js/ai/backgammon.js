// Backgammon AI: easy = random legal move; regular = tactical heuristic
// (race/pips, blocks, blots and immediate shot risk, bar, bear-off);
// pro = the same evaluation with stronger risk weighting, deeper same-turn
// (doubles) continuation search and a strict node/time budget.
//
// chooseMove(engine, state, level, seat, legal) returns one of the legal move
// objects (or null when the position has no legal moves). It never throws.

import { randomChoice, normalizeDifficulty } from './util.js';

const WIN_SCORE = 1e9;
const EPSILON = 1e-9;
const PRO_NODE_BUDGET = 5000;
const PRO_TIME_MS = 70;

function pointEntry(state, point) {
  const entry = state?.points?.[point - 1];
  return entry && typeof entry === 'object' ? entry : null;
}

function isHomePoint(seat, point) {
  return seat === 0 ? point >= 1 && point <= 6 : point >= 19 && point <= 24;
}

function pipCount(state, seat) {
  let pips = 0;
  for (let point = 1; point <= 24; point += 1) {
    const entry = pointEntry(state, point);
    if (!entry || entry.seat !== seat) continue;
    const distance = seat === 0 ? point : 25 - point;
    pips += distance * entry.count;
  }
  pips += (state?.bar?.[seat] ?? 0) * 25;
  return pips;
}

// Number of opponent checkers (including bar checkers) that could hit a blot
// owned by `ownerSeat` on `point` on the opponent's next move.
function directAttackers(state, ownerSeat, point) {
  const attacker = 1 - ownerSeat;
  let count = 0;
  if (attacker === 0) {
    // Seat 0 moves down toward 1, so attackers sit on higher points.
    for (let distance = 1; distance <= 6; distance += 1) {
      const source = point + distance;
      if (source > 24) break;
      const entry = pointEntry(state, source);
      if (entry && entry.seat === 0) count += entry.count;
    }
    const bar = state?.bar?.[0] ?? 0;
    if (bar > 0 && point >= 1 && point <= 6) count += bar;
  } else {
    // Seat 1 moves up toward 24, so attackers sit on lower points.
    for (let distance = 1; distance <= 6; distance += 1) {
      const source = point - distance;
      if (source < 1) break;
      const entry = pointEntry(state, source);
      if (entry && entry.seat === 1) count += entry.count;
    }
    const bar = state?.bar?.[1] ?? 0;
    if (bar > 0 && point >= 19 && point <= 24) count += bar;
  }
  return count;
}

function terminalScore(state, seat) {
  if (state?.status === 'finished' || state?.phase === 'finished') {
    return state.winner === seat ? WIN_SCORE : -WIN_SCORE;
  }
  return null;
}

// Static evaluation from `seat`'s point of view. Positive is good for seat.
function evaluate(state, seat, level) {
  const terminal = terminalScore(state, seat);
  if (terminal !== null) return terminal;

  const opponent = 1 - seat;
  const riskScale = level === 'pro' ? 1.35 : 1;
  let score = 0;

  // Race: lower pip count is better; off checkers are worth extra emphasis.
  score += (pipCount(state, opponent) - pipCount(state, seat)) * 1.0;
  score += ((state?.off?.[seat] ?? 0) - (state?.off?.[opponent] ?? 0)) * 30;

  // Bar: checkers on the bar lose tempo and must re-enter.
  score += ((state?.bar?.[opponent] ?? 0) - (state?.bar?.[seat] ?? 0)) * 10;

  let myRun = 0;
  let oppRun = 0;
  let maxMyRun = 0;
  let maxOppRun = 0;

  for (let point = 1; point <= 24; point += 1) {
    const entry = pointEntry(state, point);
    if (!entry || entry.seat === undefined) {
      myRun = 0;
      oppRun = 0;
      continue;
    }

    if (entry.seat === seat) {
      if (entry.count >= 2) {
        // Made point: blocks opponent and safely parks checkers.
        score += 7 + (isHomePoint(seat, point) ? 2 : 0);
        myRun += 1;
        if (myRun > maxMyRun) maxMyRun = myRun;
      } else {
        // Blot: exposed to direct shots from opponent checkers / bar.
        myRun = 0;
        const attackers = directAttackers(state, seat, point);
        score -= (10 + Math.min(attackers, 3) * 4) * riskScale;
        if (isHomePoint(opponent, point)) score -= 2;
      }
      oppRun = 0;
    } else {
      if (entry.count >= 2) {
        score -= 7 + (isHomePoint(opponent, point) ? 2 : 0);
        oppRun += 1;
        if (oppRun > maxOppRun) maxOppRun = oppRun;
      } else {
        // Opponent blot: a target for our checkers.
        oppRun = 0;
        const attackers = directAttackers(state, opponent, point);
        score += (7 + Math.min(attackers, 3) * 3) * riskScale;
        if (isHomePoint(seat, point)) score += 1;
      }
      myRun = 0;
    }
  }

  // Contiguous block (prime) strength.
  score += (maxMyRun - maxOppRun) * 3;

  // Bearing-off phase: reward having checkers safely in the home board with
  // very few left outside, slightly more for pro.
  if (level === 'pro') {
    let myHome = 0;
    let oppHome = 0;
    for (let point = 1; point <= 24; point += 1) {
      const entry = pointEntry(state, point);
      if (!entry) continue;
      if (entry.seat === seat && isHomePoint(seat, point)) myHome += entry.count;
      else if (entry.seat === opponent && isHomePoint(opponent, point)) oppHome += entry.count;
    }
    score += (myHome - oppHome) * 0.5;
  }

  return score;
}

function immediateScore(engine, state, move, seat, level) {
  try {
    const next = engine.applyMove(state, move, seat);
    return evaluate(next, seat, level);
  } catch {
    return -WIN_SCORE;
  }
}

function bestByImmediate(engine, state, legal, seat, level) {
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const move of legal) {
    const score = immediateScore(engine, state, move, seat, level);
    if (score > bestScore + EPSILON) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) <= EPSILON) {
      bestMoves.push(move);
    }
  }
  return { bestScore, bestMoves };
}

function searchContinuation(engine, state, seat, depth, ctx, level) {
  ctx.nodes += 1;
  if (
    ctx.nodes > ctx.budget ||
    (ctx.nodes % 32 === 0 && Date.now() > ctx.deadline)
  ) {
    ctx.aborted = true;
    return evaluate(state, seat, level);
  }

  const terminal = terminalScore(state, seat);
  if (terminal !== null) return terminal;

  // Only same-turn continuations are searched; once the turn passes, use the
  // static evaluation (which already accounts for blot risk and race).
  if (depth <= 0 || state.turn !== seat || state.phase !== 'move') {
    return evaluate(state, seat, level);
  }

  let moves;
  try {
    moves = engine.legalMoves(state);
  } catch {
    return evaluate(state, seat, level);
  }
  if (!Array.isArray(moves) || moves.length === 0) return evaluate(state, seat, level);

  let best = -Infinity;
  for (const move of moves) {
    let next;
    try {
      next = engine.applyMove(state, move, seat);
    } catch {
      continue;
    }
    let value;
    const nextTerminal = terminalScore(next, seat);
    if (nextTerminal !== null) {
      value = nextTerminal;
    } else if (next.turn === seat && next.phase === 'move' && depth > 1) {
      value = searchContinuation(engine, next, seat, depth - 1, ctx, level);
    } else {
      value = evaluate(next, seat, level);
    }
    if (value > best) best = value;
    if (ctx.aborted) break;
  }
  return best === -Infinity ? evaluate(state, seat, level) : best;
}

function proMove(engine, state, legal, seat) {
  // Quick static ordering so the best candidate is evaluated first if the
  // budget is ever exhausted.
  const ordered = legal
    .map((move) => ({
      move,
      quick: immediateScore(engine, state, move, seat, 'pro')
    }))
    .sort((a, b) => b.quick - a.quick);

  const ctx = {
    nodes: 0,
    budget: PRO_NODE_BUDGET,
    deadline: Date.now() + PRO_TIME_MS,
    aborted: false
  };

  let bestScore = -Infinity;
  let bestMoves = [];
  let completed = 0;

  for (const entry of ordered) {
    let next;
    try {
      next = engine.applyMove(state, entry.move, seat);
    } catch {
      continue;
    }
    let value;
    const terminal = terminalScore(next, seat);
    if (terminal !== null) {
      value = terminal;
    } else if (next.turn === seat && next.phase === 'move') {
      // Doubles (or multi-move turns): look one extra own move ahead.
      value = searchContinuation(engine, next, seat, 2, ctx, 'pro');
    } else {
      value = evaluate(next, seat, 'pro');
    }
    completed += 1;
    if (ctx.aborted) break;
    if (value > bestScore + EPSILON) {
      bestScore = value;
      bestMoves = [entry.move];
    } else if (Math.abs(value - bestScore) <= EPSILON) {
      bestMoves.push(entry.move);
    }
  }

  if (completed === 0 || bestMoves.length === 0) {
    // If everything failed/aborted before scoring, pick the best quick move.
    const topQuick = ordered[0]?.quick ?? -Infinity;
    const ties = ordered
      .filter((item) => Math.abs(item.quick - topQuick) <= EPSILON)
      .map((item) => item.move);
    return randomChoice(ties.length ? ties : legal);
  }
  return randomChoice(bestMoves);
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = Array.isArray(legal) ? legal.slice() : [];
  if (moves.length === 0) {
    try {
      const fromEngine = engine?.legalMoves?.(state);
      if (Array.isArray(fromEngine)) moves = fromEngine.slice();
    } catch {
      moves = [];
    }
  }
  if (moves.length === 0) return null;

  try {
    // A roll action is forced whenever it is the only legal action.
    const roll = moves.find((move) => move && move.type === 'roll');
    if (roll) return roll;

    const difficulty = normalizeDifficulty(level);
    if (difficulty === 'easy') return randomChoice(moves);

    const who = seat === 0 || seat === 1 ? seat : state?.turn;
    if (who !== 0 && who !== 1) return randomChoice(moves);

    let chosen;
    if (difficulty === 'pro') {
      chosen = proMove(engine, state, moves, who);
    } else {
      const { bestMoves } = bestByImmediate(engine, state, moves, who, 'regular');
      chosen = bestMoves.length ? randomChoice(bestMoves) : null;
    }

    if (chosen && moves.includes(chosen)) return chosen;
    return randomChoice(moves);
  } catch {
    return randomChoice(moves) || moves[0] || null;
  }
}

export default chooseMove;
