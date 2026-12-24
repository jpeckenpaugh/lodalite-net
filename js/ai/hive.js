// Hive AI — easy: uniform random legal move. regular: one-ply tactical
// heuristic (immediate surround wins, avoid self-surround / low queen
// liberties, build queen pressure, mobility and tile positioning). pro:
// selective two-ply minimax over the top root candidates with time + node
// budgets, plus the same tactical heuristic.
//
// The AI never mutates the supplied state and always returns an exact object
// from the supplied `legal` list (or null when there is no legal move).

import { randomChoice } from './util.js';
import {
  TILE_KINDS,
  TILE_BY_ID,
  MAX_MOVES,
  hexKey,
  neighbors,
  normalizeCoord,
  findQueen,
  queenLiberties,
  occupiedKeys,
  isQueenSurrounded,
  hive as defaultEngine
} from '../games/hive.js';

const WIN = 1e6;
const PRO_TIME_MS = 85;
const PRO_ROOT_LIMIT = 10;
const NEAR_BEST_EPS = 0.35;
const PRO_TIE_EPS = 0.02;

// Static value of each occupied neighbour around a queen (index = blocked
// neighbours, 0..6). Own-queen danger is weighted slightly higher than the
// equivalent attacking bonus so the AI does not trade its own queen for a
// near-surround.
const OPP_BLOCK = [0, 0.8, 2.6, 6.5, 16, 48, WIN];
const OWN_BLOCK = [0, 0.6, 2.0, 5.5, 16, 55, WIN];

function isObj(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function usableRootMove(move) {
  if (!isObj(move)) return null;
  if (move.type !== 'place' && move.type !== 'move') return null;
  const to = normalizeCoord(move.to);
  if (!to) return null;
  if (move.type === 'place') {
    const hasId = typeof move.tileId === 'string' && move.tileId.length > 0;
    const hasKind = typeof move.kind === 'string' && TILE_KINDS.includes(move.kind);
    if (!hasId && !hasKind) return null;
    return { move, to };
  }
  if (typeof move.tileId !== 'string' || move.tileId.length === 0) return null;
  return { move, to };
}

function validState(state) {
  return (
    isObj(state) &&
    state.status === 'playing' &&
    Array.isArray(state.board) &&
    Array.isArray(state.hands) &&
    Array.isArray(state.hands[0]) &&
    Array.isArray(state.hands[1])
  );
}

// Fast, non-validating simulation of a move that is already known to be legal
// (root moves come from `legal`; opponent replies come from engine.legalMoves).
// Returns the next state (with terminal status/winner populated) or null if the
// move could not be applied to this shape of state.
function applySim(state, move, seat) {
  if (!isObj(state) || !Array.isArray(state.board) || !Array.isArray(state.hands)) {
    return null;
  }
  if (!Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) return null;
  if (!isObj(move)) return null;
  const to = normalizeCoord(move.to);
  if (!to) return null;

  const board = state.board.slice();
  const hands = [state.hands[0].slice(), state.hands[1].slice()];
  const queenPlaced = Array.isArray(state.queenPlaced)
    ? [Boolean(state.queenPlaced[0]), Boolean(state.queenPlaced[1])]
    : [false, false];

  if (move.type === 'place') {
    const hand = hands[seat];
    let tileId = null;
    if (typeof move.tileId === 'string' && hand.includes(move.tileId)) {
      tileId = move.tileId;
    } else if (typeof move.kind === 'string') {
      tileId = hand.find((id) => TILE_BY_ID[id] && TILE_BY_ID[id].kind === move.kind) || null;
    }
    if (!tileId) return null;
    const def = TILE_BY_ID[tileId];
    if (!def || def.seat !== seat) return null;
    const idx = hand.indexOf(tileId);
    if (idx < 0) return null;
    hand.splice(idx, 1);
    board.push({
      id: def.id,
      kind: def.kind,
      seat,
      q: to.q,
      r: to.r,
      level: 0
    });
    if (def.kind === 'Q') queenPlaced[seat] = true;
  } else if (move.type === 'move') {
    if (typeof move.tileId !== 'string') return null;
    const idx = board.findIndex((t) => t && t.id === move.tileId);
    if (idx < 0) return null;
    const tile = board[idx];
    if (!tile || tile.seat !== seat) return null;
    board.splice(idx, 1);
    let height = 0;
    for (const other of board) {
      if (other && other.q === to.q && other.r === to.r) height += 1;
    }
    if (height > 0 && tile.kind !== 'B') return null;
    board.push({
      ...tile,
      q: to.q,
      r: to.r,
      level: height
    });
  } else {
    return null;
  }

  const moveCount = (Number.isFinite(state.moveCount) ? state.moveCount : 0) + 1;
  const next = {
    ...state,
    board,
    hands,
    queenPlaced,
    turn: 1 - seat,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    endReason: null,
    lastMove: {
      type: move.type,
      tileId: move.tileId,
      kind: move.kind || (move.tileId && TILE_BY_ID[move.tileId] ? TILE_BY_ID[move.tileId].kind : undefined),
      to: { q: to.q, r: to.r },
      seat
    },
    moveCount
  };

  const opponent = 1 - seat;
  if (isQueenSurrounded(board, opponent)) {
    next.status = 'finished';
    next.winner = seat;
    next.endReason = 'queen-surrounded';
    next.turn = seat;
    return next;
  }
  if (isQueenSurrounded(board, seat)) {
    next.status = 'finished';
    next.winner = opponent;
    next.endReason = 'queen-surrounded';
    next.turn = opponent;
    return next;
  }
  if (moveCount >= MAX_MOVES) {
    next.status = 'finished';
    next.winner = null;
    next.endReason = 'ply-cap';
    return next;
  }
  return next;
}

// Heuristic evaluation from rootSeat's point of view. Positive is good for
// rootSeat. Terminal positions are handled by the callers.
function evaluate(state, rootSeat) {
  const board = Array.isArray(state.board) ? state.board : [];
  const opp = 1 - rootSeat;
  const occ = occupiedKeys(board);
  let score = 0;

  const myQ = findQueen(board, rootSeat);
  const opQ = findQueen(board, opp);

  if (opQ) {
    const lib = queenLiberties(board, opp);
    const blocked = Math.max(0, Math.min(6, 6 - (lib ?? 6)));
    score += OPP_BLOCK[blocked];
  }
  if (myQ) {
    const lib = queenLiberties(board, rootSeat);
    const blocked = Math.max(0, Math.min(6, 6 - (lib ?? 6)));
    score -= OWN_BLOCK[blocked];
  }

  const myHand = Array.isArray(state.hands?.[rootSeat]) ? state.hands[rootSeat] : [];
  const myPlacements = Math.max(0, 11 - myHand.length);
  if (myHand.includes(`${rootSeat}:Q`)) {
    // Encourage getting the queen out before the forced 4th placement.
    score -= 0.45 * myPlacements + 0.35;
  }

  let myMobility = 0;
  let opMobility = 0;

  for (const tile of board) {
    if (!tile) continue;
    const isMine = tile.seat === rootSeat;
    let val = 0.35;
    if (tile.kind === 'Q') val += 0.8;
    else if (tile.kind === 'A') val += 0.55;
    else if (tile.kind === 'B') val += 0.45;
    else if (tile.kind === 'G') val += 0.35;
    else if (tile.kind === 'S') val += 0.3;
    if (Number.isFinite(tile.level) && tile.level > 0) val += 0.35 * tile.level;

    if (tile.kind === 'B' && Number.isFinite(tile.level) && tile.level > 0) {
      let underOpponent = false;
      for (const other of board) {
        if (
          other &&
          other !== tile &&
          other.q === tile.q &&
          other.r === tile.r &&
          other.level < tile.level &&
          other.seat !== tile.seat
        ) {
          underOpponent = true;
          break;
        }
      }
      if (underOpponent) val += 0.5;
    }

    const enemyQ = isMine ? opQ : myQ;
    if (tile.kind === 'G' && enemyQ) {
      const dq = enemyQ.q - tile.q;
      const dr = enemyQ.r - tile.r;
      if ((dq === 0 || dr === 0 || dq + dr === 0) && dq + dr !== 0) val += 0.4;
    }

    let emptyNbr = 0;
    for (const n of neighbors(tile.q, tile.r)) {
      if (!occ.has(hexKey(n.q, n.r))) emptyNbr += 1;
    }
    const mobW =
      tile.kind === 'A'
        ? 1.0
        : tile.kind === 'S'
          ? 0.8
          : tile.kind === 'B'
            ? 0.3
            : tile.kind === 'G'
              ? 0.25
              : 0.2;

    if (isMine) {
      score += val;
      myMobility += emptyNbr * mobW;
    } else {
      score -= val;
      opMobility += emptyNbr * mobW;
    }
  }

  score += 0.06 * (myMobility - opMobility);

  if (myQ) {
    for (const t of board) {
      if (t && t.kind === 'B' && t.seat === opp && t.q === myQ.q && t.r === myQ.r) {
        score -= 1.2;
        break;
      }
    }
  }
  if (opQ) {
    for (const t of board) {
      if (t && t.kind === 'B' && t.seat === rootSeat && t.q === opQ.q && t.r === opQ.r) {
        score += 2.0;
        break;
      }
    }
  }

  return score;
}

function resolveEngine(engine) {
  if (engine && typeof engine.legalMoves === 'function') return engine;
  return defaultEngine;
}

function collectWinningMoves(entries, state, seat) {
  const wins = [];
  for (const entry of entries) {
    const sim = applySim(state, entry.move, seat);
    if (sim && sim.status === 'finished' && sim.winner === seat) wins.push(entry);
  }
  return wins;
}

function chooseRegular(state, seat, entries) {
  const wins = [];
  const losing = [];
  const safe = [];

  for (const entry of entries) {
    const sim = applySim(state, entry.move, seat);
    if (!sim) continue;
    if (sim.status === 'finished') {
      if (sim.winner === seat) {
        wins.push(entry);
      } else if (sim.winner === 1 - seat) {
        losing.push(entry);
      } else {
        safe.push({ entry, score: 0 });
      }
      continue;
    }
    safe.push({ entry, score: evaluate(sim, seat) });
  }

  if (wins.length > 0) return randomChoice(wins).move;
  if (safe.length === 0) {
    if (losing.length > 0) return randomChoice(losing).move;
    return null;
  }

  safe.sort((a, b) => b.score - a.score);
  const top = safe[0].score;
  const near = safe.filter((item) => item.score >= top - NEAR_BEST_EPS);
  return randomChoice(near).move;
}

function orderOpponentReplies(moves, state, rootSeat) {
  const myQ = findQueen(state.board, rootSeat);
  if (!myQ) return moves;
  const myQKey = hexKey(myQ.q, myQ.r);
  const decorated = [];
  for (let i = 0; i < moves.length; i += 1) {
    const move = moves[i];
    if (!isObj(move) || !isObj(move.to)) continue;
    const toKey = hexKey(move.to.q, move.to.r);
    let danger = 0;
    const nbrs = neighbors(move.to.q, move.to.r);
    for (const n of nbrs) {
      if (hexKey(n.q, n.r) === myQKey) {
        danger += 10; // directly fills a liberty of our queen
        break;
      }
    }
    decorated.push({ move, danger, index: i, toKey });
  }
  decorated.sort((a, b) => b.danger - a.danger || a.index - b.index);
  return decorated.map((item) => item.move);
}

function choosePro(state, seat, entries, rules, started) {
  const deadline = started + PRO_TIME_MS;
  const opp = 1 - seat;
  const wins = [];
  const losing = [];
  const scored = [];

  for (const entry of entries) {
    if (Date.now() > deadline) break;
    const sim = applySim(state, entry.move, seat);
    if (!sim) continue;
    if (sim.status === 'finished') {
      if (sim.winner === seat) {
        wins.push(entry);
      } else if (sim.winner === opp) {
        losing.push(entry);
      } else {
        scored.push({ entry, staticScore: 0, state: sim });
      }
      continue;
    }
    scored.push({ entry, staticScore: evaluate(sim, seat), state: sim });
  }

  if (wins.length > 0) return randomChoice(wins).move;
  if (scored.length === 0) {
    if (losing.length > 0) return randomChoice(losing).move;
    return null;
  }

  scored.sort((a, b) => b.staticScore - a.staticScore);
  const fallbackEntry = scored[0].entry;
  const limit = Math.min(scored.length, PRO_ROOT_LIMIT);

  let bestRaw = -Infinity;
  let bestTied = [];
  let completedAny = false;

  for (let i = 0; i < limit; i += 1) {
    if (Date.now() > deadline) break;
    const cand = scored[i];
    let oppMoves;
    try {
      oppMoves = rules.legalMoves(cand.state);
    } catch {
      oppMoves = null;
    }
    if (!Array.isArray(oppMoves)) oppMoves = [];

    let value;
    if (oppMoves.length === 0) {
      // No reply for the opponent: engine treats this as stalemate draw.
      value = 0;
    } else {
      const ordered = orderOpponentReplies(oppMoves, cand.state, seat);
      let worst = Infinity;
      let aborted = false;
      for (let j = 0; j < ordered.length; j += 1) {
        if ((j & 31) === 0 && Date.now() > deadline) {
          aborted = true;
          break;
        }
        const sim2 = applySim(cand.state, ordered[j], opp);
        if (!sim2) continue;
        let replyValue;
        if (sim2.status === 'finished') {
          if (sim2.winner === seat) replyValue = WIN;
          else if (sim2.winner === opp) replyValue = -WIN;
          else replyValue = 0;
        } else {
          replyValue = evaluate(sim2, seat);
        }
        if (replyValue < worst) worst = replyValue;
        if (completedAny && worst < bestRaw - 1e-9) break; // cannot beat current best
      }
      if (aborted) break;
      value = worst === Infinity ? 0 : worst;
    }

    if (!completedAny || value > bestRaw + 1e-9) {
      bestRaw = value;
      bestTied = [cand.entry];
      completedAny = true;
    } else if (Math.abs(value - bestRaw) <= PRO_TIE_EPS) {
      bestTied.push(cand.entry);
    }
  }

  if (!completedAny) return fallbackEntry;
  return randomChoice(bestTied).move;
}

export function chooseMove(engine, state, level, seat, legal) {
  const fallbackMoves = Array.isArray(legal)
    ? legal.filter((move) => isObj(move))
    : [];

  try {
    if (state && typeof state === 'object' && state.status === 'finished') return null;

    let moves = legal;
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const usable = [];
    for (const move of moves) {
      const parsed = usableRootMove(move);
      if (parsed) usable.push(parsed);
    }
    const randomPool =
      usable.length > 0 ? usable.map((item) => item.move) : fallbackMoves.length > 0 ? fallbackMoves : moves;

    if (!validState(state)) {
      return randomChoice(randomPool) ?? moves[0] ?? null;
    }
    if (usable.length === 0) {
      return randomChoice(randomPool) ?? null;
    }

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state.turn === 0 || state.turn === 1
          ? state.turn
          : 0;

    if (level === 'easy') {
      return randomChoice(randomPool);
    }

    const rules = resolveEngine(engine);
    if (level === 'pro') {
      const picked = choosePro(state, activeSeat, usable, rules, Date.now());
      if (picked) return picked;
      return randomChoice(randomPool) ?? null;
    }

    // 'regular' and unknown levels.
    const picked = chooseRegular(state, activeSeat, usable);
    if (picked) return picked;
    return randomChoice(randomPool) ?? null;
  } catch {
    if (fallbackMoves.length === 0) {
      if (Array.isArray(legal) && legal.length > 0) {
        return legal[Math.floor(Math.random() * legal.length)] ?? legal[0] ?? null;
      }
      return null;
    }
    return randomChoice(fallbackMoves) ?? fallbackMoves[0] ?? null;
  }
}

export default chooseMove;
