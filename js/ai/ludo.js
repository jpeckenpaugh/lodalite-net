// Ludo AI — easy: uniform random legal move; regular: tactical heuristic;
// pro: stronger heuristic (values captures, home progress, safe squares and
// avoids capture threats more aggressively).
//
// chooseMove(engine, state, level, seat, legal) returns an exact object from
// `legal` (or null when there is no move). Rolling is forced, so in the roll
// phase the only legal roll object is returned. Candidate scoring is purely
// local and uses at most 4 token choices, so latency is well under 150ms.

import { randomChoice, normalizeDifficulty } from './util.js';
import {
  BASE_POS,
  HOME_POS,
  SEAT_COUNT,
  START_INDICES,
  RING_LENGTH,
  isSafePosition,
  ringIndex
} from '../games/ludo.js';

const WIN_SCORE = 1e9;

const WEIGHTS = {
  regular: {
    leaveBase: 240,
    reachHome: 760,
    enterLane: 170,
    laneStep: 26,
    advanceNearHome: 1.3,
    capture: 260,
    captureValue: 2.2,
    captureSeat: 18,
    safeLanding: 55,
    stackBonus: 22,
    escapeThreat: 60,
    riskBase: 78,
    riskProgress: 2.8,
    activeTokenBonus: 8
  },
  pro: {
    leaveBase: 300,
    reachHome: 980,
    enterLane: 220,
    laneStep: 38,
    advanceNearHome: 1.9,
    capture: 340,
    captureValue: 3.6,
    captureSeat: 26,
    safeLanding: 82,
    stackBonus: 32,
    escapeThreat: 95,
    riskBase: 128,
    riskProgress: 4.2,
    activeTokenBonus: 12
  }
};

function numberOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function validMoveList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (move) => move && typeof move === 'object' && !Array.isArray(move)
  );
}

// Number of opponent tokens on the ring that could capture a token of
// `ownerSeat` standing at relative ring position `relPos` with a roll of 1..6.
export function countCaptureThreats(tokens, ownerSeat, relPos) {
  if (!Array.isArray(tokens) || relPos < 0 || relPos > 50) return 0;
  if (isSafePosition(ownerSeat, relPos)) return 0;
  const abs = ringIndex(ownerSeat, relPos);
  let threats = 0;
  for (let other = 0; other < SEAT_COUNT; other += 1) {
    if (other === ownerSeat) continue;
    const row = tokens[other];
    if (!Array.isArray(row)) continue;
    const relTarget = ((abs - START_INDICES[other]) % RING_LENGTH + RING_LENGTH) % RING_LENGTH;
    if (relTarget > 50) continue; // skipped square for this opponent
    for (let t = 0; t < row.length; t += 1) {
      const pos = row[t];
      if (!Number.isInteger(pos) || pos < 0 || pos > 50) continue;
      const die = relTarget - pos;
      if (die >= 1 && die <= 6) threats += 1;
    }
  }
  return threats;
}

function evaluateMove(state, seat, move, difficulty) {
  const tokens = state.tokens;
  const row = tokens && tokens[seat];
  if (!Array.isArray(row)) return 0;
  const token = move.token;
  if (!Number.isInteger(token) || token < 0 || token >= row.length) return 0;
  const from = row[token];
  const die = state.dice;
  if (!Number.isInteger(from) || !Number.isInteger(die) || die < 1 || die > 6) {
    return 0;
  }

  let to;
  if (from === BASE_POS) {
    if (die !== 6) return 0;
    to = 0;
  } else if (from >= 0 && from < HOME_POS) {
    to = from + die;
    if (to > HOME_POS) return 0;
  } else {
    return 0;
  }

  const weights = WEIGHTS[difficulty] || WEIGHTS.regular;

  // Winning move always dominates.
  if (to === HOME_POS && row.every((pos, i) => i === token || pos === HOME_POS)) {
    return WIN_SCORE;
  }

  let score = 0;

  const fromProgress = from < 0 ? 0 : from + 1;
  const toProgress = to < 0 ? 0 : to + 1;
  score += (toProgress - fromProgress) * 6;

  // Prefer pushing already-advanced tokens so runners reach home sooner.
  score += to * weights.advanceNearHome * 0.5;

  if (from === BASE_POS) score += weights.leaveBase;
  if (to === HOME_POS) score += weights.reachHome;
  if (from <= 50 && to >= 51 && to < HOME_POS) score += weights.enterLane;
  if (from >= 51 && to > from && to < HOME_POS) score += weights.laneStep;

  let captureCount = 0;
  let captureValue = 0;
  let capturedSeats = 0;

  if (to <= 50) {
    const abs = ringIndex(seat, to);
    if (!isSafePosition(seat, to)) {
      for (let other = 0; other < SEAT_COUNT; other += 1) {
        if (other === seat) continue;
        const enemyRow = tokens[other];
        if (!Array.isArray(enemyRow)) continue;
        let hit = false;
        for (let t = 0; t < enemyRow.length; t += 1) {
          const pos = enemyRow[t];
          if (
            Number.isInteger(pos) &&
            pos >= 0 &&
            pos <= 50 &&
            ringIndex(other, pos) === abs
          ) {
            captureCount += 1;
            captureValue += pos + 1;
            hit = true;
          }
        }
        if (hit) capturedSeats += 1;
      }
    }
  }

  if (captureCount > 0) {
    score += captureCount * weights.capture;
    score += captureValue * weights.captureValue;
    score += capturedSeats * weights.captureSeat;
  }

  const landedSafe = to <= 50 && isSafePosition(seat, to);
  if (landedSafe) score += weights.safeLanding;

  // Stacking with own tokens / controlling a square (blocking presence).
  let ownOnTarget = 0;
  for (let i = 0; i < row.length; i += 1) {
    if (i !== token && row[i] === to && to >= 0 && to <= 55) ownOnTarget += 1;
  }
  if (ownOnTarget > 0) score += weights.stackBonus * ownOnTarget;

  // Threat at the destination after moving.
  if (to <= 50) {
    const threatsAtDest = countCaptureThreats(tokens, seat, to);
    if (threatsAtDest > 0) {
      const tokenValue = 8 + Math.max(0, to) * 0.8;
      score -= threatsAtDest * (weights.riskBase + to * weights.riskProgress) + tokenValue * 4;
    }
  }

  // Moving a threatened token to safety is valuable.
  if (from >= 0 && from <= 50) {
    const threatsNow = countCaptureThreats(tokens, seat, from);
    if (threatsNow > 0) {
      const destSafe = to >= 51 || isSafePosition(seat, to);
      const threatsAfter = to <= 50 ? countCaptureThreats(tokens, seat, to) : 0;
      if (destSafe || threatsAfter < threatsNow) {
        score += weights.escapeThreat * (threatsNow - threatsAfter + (destSafe ? 1 : 0));
      }
    }
  }

  // Small bonus for keeping more tokens active (leaving base / not blocking).
  let active = 0;
  for (const pos of row) if (pos >= 0) active += 1;
  if (from === BASE_POS) score += active * weights.activeTokenBonus;

  return score;
}

function isExactLegal(legal, candidate) {
  return Boolean(candidate) && legal.includes(candidate);
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status === 'finished') {
      return null;
    }
    const hasLegalArg = Array.isArray(legal);
    let list = validMoveList(legal);
    if (!hasLegalArg && engine && typeof engine.legalMoves === 'function') {
      list = validMoveList(engine.legalMoves(state));
    }
    if (list.length === 0) return null;

    const roll = list.find((move) => move.type === 'roll');
    if (roll) return roll;

    const moves = list.filter(
      (move) =>
        move.type === 'move' &&
        Number.isInteger(move.token) &&
        move.token >= 0 &&
        move.token < 4
    );
    if (moves.length === 0) return list[0];

    const difficulty = normalizeDifficulty(level);
    const actor = Number.isInteger(seat) ? seat : state.turn;

    if (difficulty === 'easy') {
      const choice = randomChoice(moves);
      return isExactLegal(list, choice) ? choice : moves[0];
    }

    if (moves.length === 1) return moves[0];

    let best = moves[0];
    let bestScore = -Infinity;
    for (const move of moves) {
      let score = 0;
      try {
        score = evaluateMove(state, actor, move, difficulty);
      } catch {
        score = 0;
      }
      // Random jitter only breaks ties; strategy stays heuristic.
      const jitter = Math.random() * 0.01;
      const total = score + jitter;
      if (total > bestScore) {
        bestScore = total;
        best = move;
      }
    }

    if (!isExactLegal(list, best)) {
      const fallback = randomChoice(moves);
      return isExactLegal(list, fallback) ? fallback : moves[0];
    }
    return best;
  } catch {
    try {
      const fallbackList = validMoveList(legal);
      if (fallbackList.length > 0) return fallbackList[0];
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export default chooseMove;
