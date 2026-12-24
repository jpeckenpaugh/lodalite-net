// Mancala (Kalah) AI.
//  - easy:    random legal pit
//  - regular: depth-2 alpha-beta with tactical move ordering
//  - pro:     iterative-deepening alpha-beta (up to depth 6) with budget,
//             capture/extra-turn ordering and a stone-count/store heuristic.

import { randomChoice } from './util.js';
import { simulateMove, PITS_PER_PLAYER } from '../games/mancala.js';

const PIT_COUNT = PITS_PER_PLAYER * 2;
const PRO_MAX_DEPTH = 6;
const PRO_NODE_BUDGET = 12000;
const PRO_TIME_MS = 90;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function stateIsUsable(state) {
  return (
    state &&
    Array.isArray(state.pits) &&
    state.pits.length === PIT_COUNT &&
    Array.isArray(state.stores) &&
    state.stores.length === 2
  );
}

function sideTotal(pits, seat) {
  let total = 0;
  const start = seat * PITS_PER_PLAYER;
  for (let i = 0; i < PITS_PER_PLAYER; i += 1) total += pits[start + i];
  return total;
}

function terminalValue(stores, winner, seat) {
  const diff = stores[seat] - stores[1 - seat];
  if (winner === seat) return 100000 + diff;
  if (winner === 1 - seat) return -100000 + diff;
  return diff;
}

function evaluate(pits, stores, seat, status, winner) {
  if (status === 'finished') return terminalValue(stores, winner, seat);
  const storeDiff = stores[seat] - stores[1 - seat];
  const myPits = sideTotal(pits, seat);
  const oppPits = sideTotal(pits, 1 - seat);
  // Store stones are banked; stones on your own side are slightly more likely
  // to be captured/sown into your store than the opponent's.
  return storeDiff * 2 + (myPits - oppPits) * 0.35;
}

function applySim(state, turn, ownPit) {
  const result = simulateMove(state.pits, state.stores, turn, ownPit);
  return {
    pits: result.pits,
    stores: result.stores,
    turn: result.turn,
    status: result.status,
    winner: result.winner,
    extraTurn: result.extraTurn,
    capture: result.capture
  };
}

function moveOrderScore(state, turn, ownPit) {
  const result = simulateMove(state.pits, state.stores, turn, ownPit);
  let score = 0;
  if (result.status === 'finished') {
    if (result.winner === turn) score += 50000;
    else if (result.winner === null) score += 100;
    else score -= 50000;
  }
  if (result.extraTurn) score += 40;
  if (result.capture) score += 25 + result.capture.stones * 6;
  score += (result.stores[turn] - result.stores[1 - turn]) * 2;
  return score;
}

function orderedPits(state, turn, pitList) {
  return pitList
    .map((pit) => ({ pit, order: moveOrderScore(state, turn, pit) }))
    .sort((a, b) => b.order - a.order || a.pit - b.pit)
    .map((entry) => entry.pit);
}

function legalPits(state, turn) {
  const pits = [];
  const start = turn * PITS_PER_PLAYER;
  for (let pit = 0; pit < PITS_PER_PLAYER; pit += 1) {
    if (state.pits[start + pit] > 0) pits.push(pit);
  }
  return pits;
}

function search(state, depth, alpha, beta, seat, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.budget) {
    ctx.aborted = true;
    return 0;
  }
  if ((ctx.nodes & 127) === 0 && Date.now() - ctx.started > ctx.timeBudget) {
    ctx.aborted = true;
    return 0;
  }
  if (state.status === 'finished') {
    return terminalValue(state.stores, state.winner, seat);
  }
  if (depth <= 0) {
    return evaluate(state.pits, state.stores, seat, state.status, state.winner);
  }

  const turn = state.turn;
  const pits = legalPits(state, turn);
  if (pits.length === 0) {
    return evaluate(state.pits, state.stores, seat, state.status, state.winner);
  }
  const ordered = orderedPits(state, turn, pits);
  const maximizing = turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  for (let i = 0; i < ordered.length; i += 1) {
    const next = applySim(state, turn, ordered[i]);
    let value;
    if (next.status === 'finished') {
      value = terminalValue(next.stores, next.winner, seat);
    } else {
      value = search(next, depth - 1, alpha, beta, seat, ctx);
    }
    if (ctx.aborted) return 0;
    if (maximizing) {
      if (value > best) best = value;
      if (value > alpha) alpha = value;
    } else {
      if (value < best) best = value;
      if (value < beta) beta = value;
    }
    if (alpha >= beta) break;
  }
  return best;
}

function rootSearch(state, seat, legal, depth, ctx, preferredPit) {
  const turn = state.turn;
  const legalPitsList = legal.map((m) => m.pit);
  let ordered = orderedPits(state, turn, legalPitsList);
  if (isInt(preferredPit)) {
    const index = ordered.indexOf(preferredPit);
    if (index > 0) {
      ordered.splice(index, 1);
      ordered.unshift(preferredPit);
    }
  }
  const maximizing = turn === seat;
  let alpha = -Infinity;
  let beta = Infinity;
  let bestPit = ordered[0];
  let bestValue = maximizing ? -Infinity : Infinity;

  for (let i = 0; i < ordered.length; i += 1) {
    const pit = ordered[i];
    const next = applySim(state, turn, pit);
    let value;
    if (next.status === 'finished') {
      value = terminalValue(next.stores, next.winner, seat);
    } else {
      value = search(next, depth - 1, alpha, beta, seat, ctx);
    }
    if (ctx.aborted) break;
    if (maximizing) {
      if (value > bestValue) {
        bestValue = value;
        bestPit = pit;
      }
      if (value > alpha) alpha = value;
    } else {
      if (value < bestValue) {
        bestValue = value;
        bestPit = pit;
      }
      if (value < beta) beta = value;
    }
  }
  return { pit: bestPit, complete: !ctx.aborted };
}

function regularMove(state, seat, legal) {
  const ctx = {
    nodes: 0,
    budget: 4000,
    aborted: false,
    started: Date.now(),
    timeBudget: 80
  };
  const result = rootSearch({ ...state, turn: state.turn }, seat, legal, 2, ctx, null);
  return result.pit;
}

function proMove(state, seat, legal) {
  const started = Date.now();
  if (legal.length === 1) return legal[0].pit;
  let bestPit = orderMoveHeuristic(state, seat, legal);
  for (let depth = 1; depth <= PRO_MAX_DEPTH; depth += 1) {
    const ctx = {
      nodes: 0,
      budget: PRO_NODE_BUDGET,
      aborted: false,
      started,
      timeBudget: PRO_TIME_MS
    };
    const result = rootSearch(state, seat, legal, depth, ctx, bestPit);
    if (result.complete) bestPit = result.pit;
    if (ctx.nodes > PRO_NODE_BUDGET) break;
    if (Date.now() - started > PRO_TIME_MS) break;
  }
  return bestPit;
}

function orderMoveHeuristic(state, seat, legal) {
  let best = legal[0].pit;
  let bestScore = -Infinity;
  for (const move of legal) {
    const score = moveOrderScore(state, seat, move.pit);
    if (score > bestScore || (score === bestScore && move.pit < best)) {
      bestScore = score;
      best = move.pit;
    }
  }
  return best;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;

    const fallback = () => randomChoice(moves) ?? moves[0];

    if (level !== 'regular' && level !== 'pro') {
      return fallback();
    }
    if (!stateIsUsable(state)) return fallback();
    if (state.turn !== 0 && state.turn !== 1) return fallback();

    let pit;
    if (level === 'pro') pit = proMove(state, activeSeat, moves);
    else pit = regularMove(state, activeSeat, moves);

    const match = moves.find((move) => move && move.pit === pit);
    return match ?? fallback();
  } catch {
    if (Array.isArray(moves) && moves.length > 0) {
      return randomChoice(moves) ?? moves[0];
    }
    return null;
  }
}

export default chooseMove;
