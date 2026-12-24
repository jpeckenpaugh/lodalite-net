// Tsuro AI.
//
// chooseMove(engine, state, level, seat, legal) returns one of the exact move
// objects passed in `legal` (or null when there is no legal move). Never throws
// on normal states.
//
// - easy:    uniform random legal move
// - regular: 1-ply heuristic — avoid losing/eliminated lines, keep own pawn
//            away from the edge and push the opponent toward the edge
// - pro:     budgeted 2-ply worst-case search. Opponent replies are generated
//            from a deterministic synthetic hand derived only from the AI's
//            own hand and public state (never from the opponent's real hand).
//            Deadline ~45ms, returns immediately when only one move exists.

import { randomChoice } from './util.js';
import { BOARD_SIZE, TILE_COUNT } from '../games/tsuro.js';

const PRO_DEADLINE_MS = 45;
const WIN_SCORE = 100000;
const LOSS_SCORE = -100000;
const DRAW_SCORE = -250;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function safeApply(engine, state, move, seat) {
  if (!engine || typeof engine.applyMove !== 'function') return null;
  try {
    return engine.applyMove(state, move, seat);
  } catch {
    return null;
  }
}

function terminalScore(state, seat) {
  if (!state || state.status !== 'finished') return null;
  if (state.winner === seat) return WIN_SCORE;
  if (state.winner === null || state.winner === undefined) return DRAW_SCORE;
  return LOSS_SCORE;
}

function edgeDistance(cell) {
  if (!cell || !isInt(cell.r) || !isInt(cell.c)) return 0;
  return Math.min(cell.r, cell.c, BOARD_SIZE - 1 - cell.r, BOARD_SIZE - 1 - cell.c);
}

function centerProximity(cell) {
  if (!cell || !isInt(cell.r) || !isInt(cell.c)) return 0;
  const mid = (BOARD_SIZE - 1) / 2;
  return Math.max(0, mid * 2 - (Math.abs(cell.r - mid) + Math.abs(cell.c - mid)));
}

function evaluate(state, rootSeat) {
  const terminal = terminalScore(state, rootSeat);
  if (terminal !== null) return terminal;
  if (!state || !Array.isArray(state.pawns)) return 0;
  const oppSeat = 1 - rootSeat;
  const mine = state.pawns[rootSeat];
  const theirs = state.pawns[oppSeat];
  if (!mine) return LOSS_SCORE;
  if (!theirs) return WIN_SCORE;

  const myCell = mine.cell;
  const oppCell = theirs.cell;
  const myEdge = edgeDistance(myCell);
  const oppEdge = edgeDistance(oppCell);
  const myCenter = centerProximity(myCell);
  const oppCenter = centerProximity(oppCell);

  let score = 0;
  // Central cells are less exposed; edge rows/cols risk an exit next turn.
  score += myEdge * 34 + myCenter * 9;
  score -= oppEdge * 28 + oppCenter * 5;
  // Prefer holding more tiles; hand count is public information.
  const myHand = Array.isArray(state.hands?.[rootSeat]) ? state.hands[rootSeat].length : 0;
  const oppHand = Array.isArray(state.hands?.[oppSeat]) ? state.hands[oppSeat].length : 0;
  score += (myHand - oppHand) * 3;
  if (state.turn === rootSeat) score += 4;
  return score;
}

function makeSyntheticHand(state, seat, moveCount) {
  const ownHand = Array.isArray(state?.hands?.[seat]) ? state.hands[seat] : [];
  const banned = new Set(ownHand);
  const hand = [];
  const base = isInt(moveCount) ? moveCount : 0;
  const offsets = [7, 13, 23, 5, 11, 17, 29, 3];
  let step = 0;
  while (hand.length < 3 && step < 64) {
    const candidate = (base + (ownHand[0] ?? 0) + offsets[step % offsets.length] + step * 2) % TILE_COUNT;
    step += 1;
    const id = ((candidate % TILE_COUNT) + TILE_COUNT) % TILE_COUNT;
    if (banned.has(id)) continue;
    banned.add(id);
    hand.push(id);
  }
  return hand;
}

function makeOpponentView(state, seat, moveCount) {
  const oppSeat = 1 - seat;
  const hands = [
    Array.isArray(state.hands?.[0]) ? state.hands[0].slice() : [],
    Array.isArray(state.hands?.[1]) ? state.hands[1].slice() : []
  ];
  // Never read the real opponent hand: replace it with a synthetic one.
  hands[oppSeat] = makeSyntheticHand(state, seat, moveCount);
  return { ...state, hands, turn: oppSeat };
}

function worstOpponentReply(engine, child, seat, ctx) {
  const oppState = makeOpponentView(child, seat, child.moveCount);
  let replies;
  try {
    replies = engine.legalMoves(oppState);
  } catch {
    replies = [];
  }
  if (!Array.isArray(replies) || replies.length === 0) {
    // Opponent cannot move -> stalled draw (or current evaluation).
    return child.status === 'finished'
      ? evaluate(child, seat)
      : DRAW_SCORE;
  }
  let worst = Infinity;
  for (const reply of replies) {
    if (Date.now() > ctx.deadline) break;
    const grand = safeApply(engine, oppState, reply, oppState.turn);
    if (!grand) continue;
    const value = evaluate(grand, seat);
    if (value < worst) worst = value;
    if (worst <= LOSS_SCORE) break;
  }
  return Number.isFinite(worst) ? worst : evaluate(child, seat);
}

function chooseBest(candidates, scoreOf, rngTie = true) {
  if (candidates.length === 0) return null;
  let bestScore = -Infinity;
  let best = [];
  for (const candidate of candidates) {
    const score = scoreOf(candidate);
    if (score > bestScore) {
      bestScore = score;
      best = [candidate];
    } else if (score === bestScore) {
      best.push(candidate);
    }
  }
  if (rngTie && best.length > 1) return randomChoice(best) ?? best[0];
  return best[0];
}

export function chooseTsuroMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') {
      return null;
    }
    let moves = Array.isArray(legal)
      ? legal.filter((m) => m && typeof m === 'object')
      : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      const generated = engine.legalMoves(state);
      if (Array.isArray(generated)) {
        moves = generated.filter((m) => m && typeof m === 'object');
      }
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    if (playSeat !== 0 && playSeat !== 1) return null;
    if (playSeat !== state.turn) return null;

    if (level === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    const shapeOk =
      Array.isArray(state.board) &&
      Array.isArray(state.pawns) &&
      state.pawns.length === 2 &&
      Array.isArray(state.hands);
    if (!shapeOk || !engine || typeof engine.applyMove !== 'function') {
      return randomChoice(moves) ?? moves[0];
    }

    const candidates = [];
    for (const move of moves) {
      const child = safeApply(engine, state, move, playSeat);
      if (child) candidates.push({ move, child });
    }
    if (candidates.length === 0) return randomChoice(moves) ?? moves[0];
    if (candidates.length === 1) return candidates[0].move;

    if (level === 'pro') {
      const ctx = { nodes: 0, deadline: Date.now() + PRO_DEADLINE_MS };
      const scored = [];
      for (const candidate of candidates) {
        if (Date.now() > ctx.deadline && scored.length > 0) break;
        let score;
        if (candidate.child.status === 'finished') {
          score = evaluate(candidate.child, playSeat);
        } else if (candidate.child.turn === playSeat) {
          score = evaluate(candidate.child, playSeat);
        } else {
          score = worstOpponentReply(engine, candidate.child, playSeat, ctx);
        }
        scored.push({ move: candidate.move, score });
      }
      if (scored.length === 0) {
        const picked = chooseBest(candidates, (c) => evaluate(c.child, playSeat));
        return picked?.move ?? randomChoice(moves) ?? moves[0];
      }
      const picked = chooseBest(scored, (c) => c.score);
      return picked?.move ?? randomChoice(moves) ?? moves[0];
    }

    const picked = chooseBest(candidates, (c) => evaluate(c.child, playSeat));
    return picked?.move ?? randomChoice(moves) ?? moves[0];
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) {
        return randomChoice(legal) ?? legal[0];
      }
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseMove(engine, state, level, seat, legal) {
  return chooseTsuroMove(engine, state, level, seat, legal);
}

export default chooseMove;
