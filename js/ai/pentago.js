// Pentago AI — easy: random legal move; regular: immediate win/avoid-loss
// rotation heuristics plus a one-turn (place + rotate) evaluation; pro:
// iterative-deepening alpha-beta minimax (place and rotate are separate plies)
// budgeted by time + node count to stay comfortably under 150ms.
//
// Internal board is a flat Uint8Array(36): 0 empty, 1 = seat 0, 2 = seat 1.
// Public moves are the exact objects from `legal`.

import { randomChoice } from './util.js';

const SIZE = 6;
const CELLS = SIZE * SIZE;
const INF = 1e12;
const WIN_SCORE = 1e8;
const PRO_TIME_MS = 70;
const PRO_NODE_BUDGET = 12000;
const ROOT_PLACE_LIMIT_DEEP = 12;
const INNER_PLACE_LIMIT = 10;
const INNER_PLACE_LIMIT_SHALLOW = 7;

// Length-5 windows as flat cell indices.
const FLAT_WINDOWS = [];
for (let r = 0; r < SIZE; r += 1) {
  for (let c = 0; c <= SIZE - 5; c += 1) {
    FLAT_WINDOWS.push([
      r * SIZE + c,
      r * SIZE + c + 1,
      r * SIZE + c + 2,
      r * SIZE + c + 3,
      r * SIZE + c + 4
    ]);
  }
}
for (let r = 0; r <= SIZE - 5; r += 1) {
  for (let c = 0; c < SIZE; c += 1) {
    FLAT_WINDOWS.push([
      r * SIZE + c,
      (r + 1) * SIZE + c,
      (r + 2) * SIZE + c,
      (r + 3) * SIZE + c,
      (r + 4) * SIZE + c
    ]);
  }
}
for (let r = 0; r <= SIZE - 5; r += 1) {
  for (let c = 0; c <= SIZE - 5; c += 1) {
    FLAT_WINDOWS.push([
      r * SIZE + c,
      (r + 1) * SIZE + c + 1,
      (r + 2) * SIZE + c + 2,
      (r + 3) * SIZE + c + 3,
      (r + 4) * SIZE + c + 4
    ]);
  }
}
for (let r = 0; r <= SIZE - 5; r += 1) {
  for (let c = 4; c < SIZE; c += 1) {
    FLAT_WINDOWS.push([
      r * SIZE + c,
      (r + 1) * SIZE + c - 1,
      (r + 2) * SIZE + c - 2,
      (r + 3) * SIZE + c - 3,
      (r + 4) * SIZE + c - 4
    ]);
  }
}

const CELL_WINDOWS = Array.from({ length: CELLS }, () => []);
for (let w = 0; w < FLAT_WINDOWS.length; w += 1) {
  for (const idx of FLAT_WINDOWS[w]) CELL_WINDOWS[idx].push(w);
}

// ROT_PERMS[quadrant][dirIndex] maps destination index -> source index.
// dirIndex 0 = cw, 1 = ccw.
const ROT_PERMS = [];
for (let q = 0; q < 4; q += 1) {
  const r0 = q >= 2 ? 3 : 0;
  const c0 = q % 2 === 1 ? 3 : 0;
  const pair = [];
  for (let d = 0; d < 2; d += 1) {
    const perm = new Uint8Array(CELLS);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const idx = r * SIZE + c;
        const inQ = r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3;
        if (!inQ) {
          perm[idx] = idx;
          continue;
        }
        const a = r - r0;
        const b = c - c0;
        let srcR;
        let srcC;
        if (d === 0) {
          // cw: dest(a,b) <- old(2-b, a)
          srcR = r0 + (2 - b);
          srcC = c0 + a;
        } else {
          // ccw: dest(a,b) <- old(b, 2-a)
          srcR = r0 + b;
          srcC = c0 + (2 - a);
        }
        perm[idx] = srcR * SIZE + srcC;
      }
    }
    pair.push(perm);
  }
  ROT_PERMS.push(pair);
}

const WINDOW_WEIGHTS = [0, 1, 12, 110, 1400, 200000];
const CENTER_CELLS = new Set([14, 15, 20, 21]); // (2,2),(2,3),(3,2),(3,3)

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function toFlat(board) {
  const flat = new Uint8Array(CELLS);
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < SIZE; c += 1) {
      const v = row[c];
      if (v === 0) flat[r * SIZE + c] = 1;
      else if (v === 1) flat[r * SIZE + c] = 2;
    }
  }
  return flat;
}

function hasFive(flat, color) {
  for (let w = 0; w < FLAT_WINDOWS.length; w += 1) {
    const win = FLAT_WINDOWS[w];
    if (
      flat[win[0]] === color &&
      flat[win[1]] === color &&
      flat[win[2]] === color &&
      flat[win[3]] === color &&
      flat[win[4]] === color
    ) {
      return true;
    }
  }
  return false;
}

function boardFull(flat) {
  for (let i = 0; i < CELLS; i += 1) if (flat[i] === 0) return false;
  return true;
}

function rotateFlat(flat, quadrant, dirIndex) {
  const perm = ROT_PERMS[quadrant][dirIndex];
  const out = new Uint8Array(CELLS);
  for (let i = 0; i < CELLS; i += 1) out[i] = flat[perm[i]];
  return out;
}

function centerBonus(idx) {
  const r = (idx / SIZE) | 0;
  const c = idx % SIZE;
  if (CENTER_CELLS.has(idx)) return 10;
  const d = Math.max(Math.abs(r - 2.5), Math.abs(c - 2.5));
  return Math.max(0, 3.5 - d) * 2;
}

// Static board evaluation from rootColor's point of view.
function evaluate(flat, rootColor) {
  const opp = 3 - rootColor;
  let score = 0;
  for (let w = 0; w < FLAT_WINDOWS.length; w += 1) {
    const win = FLAT_WINDOWS[w];
    let mine = 0;
    let theirs = 0;
    for (let k = 0; k < 5; k += 1) {
      const v = flat[win[k]];
      if (v === rootColor) mine += 1;
      else if (v === opp) theirs += 1;
    }
    if (mine && theirs) continue;
    if (mine) score += WINDOW_WEIGHTS[mine];
    else if (theirs) score -= WINDOW_WEIGHTS[theirs] * 1.08;
  }
  for (const idx of CENTER_CELLS) {
    const v = flat[idx];
    if (v === rootColor) score += 4;
    else if (v === opp) score -= 4;
  }
  return score;
}

// Cheap ordering heuristic for placing `color` at empty idx (does not mutate).
function pointValue(flat, idx, color) {
  const opp = 3 - color;
  let total = 0;
  const wins = CELL_WINDOWS[idx];
  for (let i = 0; i < wins.length; i += 1) {
    const win = FLAT_WINDOWS[wins[i]];
    let mine = 1;
    let blocked = false;
    for (let k = 0; k < 5; k += 1) {
      const p = win[k];
      if (p === idx) continue;
      const v = flat[p];
      if (v === color) mine += 1;
      else if (v === opp) {
        blocked = true;
        break;
      }
    }
    if (!blocked) total += WINDOW_WEIGHTS[mine];
  }
  for (let i = 0; i < wins.length; i += 1) {
    const win = FLAT_WINDOWS[wins[i]];
    let theirs = 1;
    let blocked = false;
    for (let k = 0; k < 5; k += 1) {
      const p = win[k];
      if (p === idx) continue;
      const v = flat[p];
      if (v === opp) theirs += 1;
      else if (v === color) {
        blocked = true;
        break;
      }
    }
    if (!blocked) total += WINDOW_WEIGHTS[theirs] * 0.85;
  }
  return total + centerBonus(idx);
}

function orderedPlaceIndices(flat, color) {
  const entries = [];
  for (let idx = 0; idx < CELLS; idx += 1) {
    if (flat[idx] === 0) entries.push({ idx, score: pointValue(flat, idx, color) });
  }
  entries.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return entries.map((entry) => entry.idx);
}

// ------------------------------ Search ----------------------------------

function search(flat, phase, moverColor, depth, alpha, beta, rootColor, ctx, ply) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.nodeBudget) {
    ctx.aborted = true;
    return 0;
  }
  if ((ctx.nodes & 63) === 0 && Date.now() - ctx.started > ctx.timeBudget) {
    ctx.aborted = true;
    return 0;
  }
  if (depth <= 0) return evaluate(flat, rootColor);

  const maximizing = moverColor === rootColor;

  if (phase === 'place') {
    const empties = orderedPlaceIndices(flat, moverColor);
    if (empties.length === 0) return evaluate(flat, rootColor);
    const limit = Math.min(
      empties.length,
      depth >= 2 ? INNER_PLACE_LIMIT : INNER_PLACE_LIMIT_SHALLOW
    );
    let best = maximizing ? -INF : INF;
    for (let i = 0; i < limit; i += 1) {
      const idx = empties[i];
      flat[idx] = moverColor;
      const value = search(
        flat,
        'rotate',
        moverColor,
        depth - 1,
        alpha,
        beta,
        rootColor,
        ctx,
        ply + 1
      );
      flat[idx] = 0;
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

  // phase === 'rotate'
  let winningRotation = false;
  const rotations = [];
  for (let q = 0; q < 4; q += 1) {
    for (let d = 0; d < 2; d += 1) {
      const rotated = rotateFlat(flat, q, d);
      if (hasFive(rotated, moverColor)) {
        winningRotation = true;
        break;
      }
      rotations.push(rotated);
    }
    if (winningRotation) break;
  }
  if (winningRotation) {
    return moverColor === rootColor ? WIN_SCORE - ply : -WIN_SCORE + ply;
  }

  const infos = [];
  for (let i = 0; i < rotations.length; i += 1) {
    const rotated = rotations[i];
    if (hasFive(rotated, 3 - moverColor)) {
      const winner = 3 - moverColor;
      const value = winner === rootColor ? WIN_SCORE - ply : -WIN_SCORE + ply;
      infos.push({ rotated, terminal: true, value });
    } else if (boardFull(rotated)) {
      infos.push({ rotated, terminal: true, value: 0 });
    } else {
      infos.push({ rotated, terminal: false, value: evaluate(rotated, rootColor) });
    }
  }
  infos.sort((a, b) =>
    maximizing ? b.value - a.value : a.value - b.value
  );

  let best = maximizing ? -INF : INF;
  for (let i = 0; i < infos.length; i += 1) {
    const info = infos[i];
    let value;
    if (info.terminal) {
      value = info.value;
    } else {
      value = search(
        info.rotated,
        'place',
        3 - moverColor,
        depth - 1,
        alpha,
        beta,
        rootColor,
        ctx,
        ply + 1
      );
    }
    if (ctx.aborted) return 0;
    if (maximizing) {
      if (value > best) best = value;
      if (value > alpha) alpha = value;
    } else {
      if (value < best) best = value;
      if (value < beta) beta = value;
    }
    if (maximizing && value >= WIN_SCORE - 1000) return value;
    if (!maximizing && value <= -WIN_SCORE + 1000) return value;
    if (alpha >= beta) break;
  }
  return best;
}

// --------------------------- Difficulty picks ---------------------------

function easyPick(phase, placeEntries, rotateEntries) {
  const list = phase === 'rotate' ? rotateEntries : placeEntries;
  if (list.length === 0) return null;
  const index = Math.floor(Math.random() * list.length);
  const bounded = index >= 0 && index < list.length ? index : 0;
  return list[bounded];
}

function regularRotate(flat, rootColor, rotateEntries) {
  const oppColor = 3 - rootColor;
  const wins = [];
  let bestVal = -INF;
  let bestEntries = [];

  for (const entry of rotateEntries) {
    const rotated = rotateFlat(flat, entry.quadrant, entry.dirIndex);
    if (hasFive(rotated, rootColor)) {
      wins.push(entry);
      continue;
    }
    let value;
    if (hasFive(rotated, oppColor)) {
      value = -WIN_SCORE;
    } else if (boardFull(rotated)) {
      value = 0;
    } else {
      value = evaluate(rotated, rootColor);
    }
    if (value > bestVal) {
      bestVal = value;
      bestEntries = [entry];
    } else if (value === bestVal) {
      bestEntries.push(entry);
    }
  }

  if (wins.length > 0) return randomChoice(wins);
  if (bestEntries.length === 0) return randomChoice(rotateEntries);
  return randomChoice(bestEntries);
}

function regularPlace(flat, rootColor, placeEntries) {
  const oppColor = 3 - rootColor;
  let bestVal = -INF;
  let bestEntries = [];

  for (const entry of placeEntries) {
    const idx = entry.idx;
    flat[idx] = rootColor; // color value: seat 0 -> 1, seat 1 -> 2
    let bestRotationVal = -INF;
    for (let q = 0; q < 4; q += 1) {
      for (let d = 0; d < 2; d += 1) {
        const rotated = rotateFlat(flat, q, d);
        let value;
        if (hasFive(rotated, rootColor)) value = WIN_SCORE;
        else if (hasFive(rotated, oppColor)) value = -WIN_SCORE;
        else if (boardFull(rotated)) value = 0;
        else value = evaluate(rotated, rootColor);
        if (value > bestRotationVal) bestRotationVal = value;
      }
    }
    flat[idx] = 0;
    const value = bestRotationVal + centerBonus(idx) * 0.5;
    if (value > bestVal) {
      bestVal = value;
      bestEntries = [entry];
    } else if (value === bestVal) {
      bestEntries.push(entry);
    }
  }

  if (bestEntries.length === 0) return randomChoice(placeEntries);
  return randomChoice(bestEntries);
}

function proRotate(flat, rootColor, rotateEntries, started) {
  const oppColor = 3 - rootColor;
  const initial = [];
  const winning = [];
  for (const entry of rotateEntries) {
    const rotated = rotateFlat(flat, entry.quadrant, entry.dirIndex);
    if (hasFive(rotated, rootColor)) {
      winning.push(entry);
      continue;
    }
    let hint;
    let terminal = false;
    let value = 0;
    if (hasFive(rotated, oppColor)) {
      terminal = true;
      value = -WIN_SCORE;
      hint = value;
    } else if (boardFull(rotated)) {
      terminal = true;
      value = 0;
      hint = 0;
    } else {
      hint = evaluate(rotated, rootColor);
    }
    initial.push({ entry, rotated, terminal, value, hint });
  }
  if (winning.length > 0) return randomChoice(winning);
  initial.sort((a, b) => b.hint - a.hint);

  const depths = [1, 3];
  let bestEntry = initial.length > 0 ? initial[0].entry : rotateEntries[0];

  for (const depth of depths) {
    const ctx = {
      nodes: 0,
      aborted: false,
      started,
      timeBudget: PRO_TIME_MS,
      nodeBudget: PRO_NODE_BUDGET
    };
    let iterBest = null;
    let iterBestValue = -INF;
    let alpha = -INF;
    const iterValues = new Map();
    for (let i = 0; i < initial.length; i += 1) {
      const item = initial[i];
      let value;
      if (item.terminal) {
        value = item.value;
      } else {
        value = search(
          item.rotated,
          'place',
          oppColor,
          depth - 1,
          alpha,
          INF,
          rootColor,
          ctx,
          1
        );
      }
      if (ctx.aborted) break;
      iterValues.set(item, value);
      if (value > iterBestValue) {
        iterBestValue = value;
        iterBest = item;
      }
      if (value > alpha) alpha = value;
      if (Date.now() - started > PRO_TIME_MS) {
        ctx.aborted = true;
        break;
      }
    }
    if (!ctx.aborted && iterBest !== null) {
      bestEntry = iterBest.entry;
      initial.sort((a, b) => {
        const va = iterValues.has(a) ? iterValues.get(a) : -INF;
        const vb = iterValues.has(b) ? iterValues.get(b) : -INF;
        return vb - va;
      });
    }
    if (ctx.aborted || Date.now() - started > PRO_TIME_MS) break;
  }
  return bestEntry;
}

function proPlace(flat, rootColor, placeEntries, started) {
  const ordered = placeEntries
    .map((entry) => ({
      entry,
      score: pointValue(flat, entry.idx, rootColor)
    }))
    .sort((a, b) => b.score - a.score || a.entry.idx - b.entry.idx)
    .map((item) => item.entry);

  let bestEntry = ordered[0];
  let shallowValues = new Map();
  let candidates = ordered;

  const depths = [2, 4];
  for (const depth of depths) {
    if (depth === 4) {
      candidates = ordered
        .slice()
        .sort((a, b) => {
          const va = shallowValues.has(a) ? shallowValues.get(a) : -INF;
          const vb = shallowValues.has(b) ? shallowValues.get(b) : -INF;
          return vb - va;
        })
        .slice(0, ROOT_PLACE_LIMIT_DEEP);
    }
    const ctx = {
      nodes: 0,
      aborted: false,
      started,
      timeBudget: PRO_TIME_MS,
      nodeBudget: PRO_NODE_BUDGET
    };
    let iterBest = null;
    let iterBestValue = -INF;
    let alpha = -INF;
    const iterValues = new Map();
    for (let i = 0; i < candidates.length; i += 1) {
      const entry = candidates[i];
      const idx = entry.idx;
      flat[idx] = rootColor;
      const value = search(
        flat,
        'rotate',
        rootColor,
        depth - 1,
        alpha,
        INF,
        rootColor,
        ctx,
        1
      );
      flat[idx] = 0;
      if (ctx.aborted) break;
      iterValues.set(entry, value);
      if (value > iterBestValue) {
        iterBestValue = value;
        iterBest = entry;
      }
      if (value > alpha) alpha = value;
      if (Date.now() - started > PRO_TIME_MS) {
        ctx.aborted = true;
        break;
      }
    }
    if (!ctx.aborted && iterBest !== null) {
      bestEntry = iterBest;
      if (depth === 2) shallowValues = iterValues;
    }
    if (ctx.aborted || Date.now() - started > PRO_TIME_MS) break;
  }
  return bestEntry;
}

// ------------------------------ Entry -----------------------------------

export function chooseMove(engine, state, level, seat, legal) {
  let fallbackMoves = Array.isArray(legal)
    ? legal.filter((move) => move && typeof move === 'object')
    : [];
  try {
    if (state && state.status === 'finished') return null;

    let moves = legal;
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;
    if (fallbackMoves.length === 0) {
      fallbackMoves = moves.filter((move) => move && typeof move === 'object');
    }
    if (fallbackMoves.length === 0) {
      return moves[Math.floor(Math.random() * moves.length)] ?? moves[0] ?? null;
    }

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;
    const rootColor = activeSeat + 1;

    const placeEntries = [];
    const rotateEntries = [];
    const placeSeen = new Set();
    const rotateSeen = new Set();

    for (const move of moves) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'place') {
        if (!isInt(move.r) || !isInt(move.c)) continue;
        if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE) continue;
        const idx = move.r * SIZE + move.c;
        if (placeSeen.has(idx)) continue;
        placeSeen.add(idx);
        placeEntries.push({ move, idx });
      } else if (move.type === 'rotate') {
        if (!isInt(move.quadrant) || move.quadrant < 0 || move.quadrant > 3) continue;
        if (move.dir !== 'cw' && move.dir !== 'ccw') continue;
        const dirIndex = move.dir === 'ccw' ? 1 : 0;
        const key = `${move.quadrant}:${dirIndex}`;
        if (rotateSeen.has(key)) continue;
        rotateSeen.add(key);
        rotateEntries.push({
          move,
          quadrant: move.quadrant,
          dirIndex
        });
      }
    }

    let phase;
    if (state && (state.phase === 'place' || state.phase === 'rotate')) {
      phase = state.phase;
    } else if (rotateEntries.length > 0 && placeEntries.length === 0) {
      phase = 'rotate';
    } else {
      phase = 'place';
    }
    const activeEntries = phase === 'rotate' ? rotateEntries : placeEntries;
    if (activeEntries.length === 0) {
      return randomChoice(fallbackMoves) ?? fallbackMoves[0];
    }

    const hasBoard =
      state &&
      Array.isArray(state.board) &&
      state.board.length === SIZE &&
      state.board.every((row) => Array.isArray(row) && row.length === SIZE);

    if (!hasBoard) {
      return randomChoice(activeEntries).move;
    }

    // Validate the parsed board is shaped correctly enough to flatten.
    const flat = toFlat(state.board);

    if (level === 'easy') {
      return easyPick(phase, placeEntries, rotateEntries).move;
    }

    if (level === 'pro') {
      const started = Date.now();
      const chosen =
        phase === 'rotate'
          ? proRotate(flat, rootColor, rotateEntries, started)
          : proPlace(flat, rootColor, placeEntries, started);
      if (chosen && chosen.move) return chosen.move;
      return randomChoice(activeEntries).move;
    }

    // 'regular' and unknown levels behave like regular.
    const chosen =
      phase === 'rotate'
        ? regularRotate(flat, rootColor, rotateEntries)
        : regularPlace(flat, rootColor, placeEntries);
    if (chosen && chosen.move) return chosen.move;
    return randomChoice(activeEntries).move;
  } catch {
    if (fallbackMoves.length === 0) return null;
    return randomChoice(fallbackMoves) ?? fallbackMoves[0] ?? null;
  }
}

export default chooseMove;
