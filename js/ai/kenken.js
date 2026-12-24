// KenKen AI — pure, DOM-free, never throws, always returns an exact legal
// move from `legal` (or null when there are no legal moves).
//
// Difficulty tiers:
//   easy    — loose/random legal placement; repairs wrong entries first (like
//             a distracted solver), so it makes mistakes and later erases them.
//   regular — clears wrong entries, then places the solution value using MRV
//             (minimum remaining values among legal placements) with a random
//             tie-break.
//   pro     — deterministic solver: clears wrong entries (preferring an
//             invalid completed cage), then places the solution value in the
//             cell with the fewest legal candidates, breaking ties by the
//             most nearly complete cage and row-major order.
//
// If the supplied solution is missing or does not satisfy the cages, regular
// and pro fall back to a legal constraint-aware placeholder (preferring moves
// that keep the affected cage arithmetically feasible) and finally a random
// legal move. Decision latency is well under 1ms for standard puzzle sizes.

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const idx = Math.floor(Math.random() * list.length);
  return list[idx >= 0 && idx < list.length ? idx : 0];
}

function cageStatus(cage, board, size) {
  if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells) || cage.cells.length === 0) {
    return 'invalid';
  }
  const values = [];
  for (const cell of cage.cells) {
    if (!cell || !isInt(cell.r) || !isInt(cell.c)) return 'invalid';
    if (cell.r < 0 || cell.c < 0 || cell.r >= size || cell.c >= size) return 'invalid';
    const value = board[cell.r][cell.c];
    if (!isInt(value) || value <= 0) return 'incomplete';
    values.push(value);
  }
  const target = cage.target;
  if (cage.op === null || cage.op === undefined) {
    return values.length === 1 && values[0] === target ? 'valid' : 'invalid';
  }
  if (cage.op === '+') {
    return values.reduce((total, value) => total + value, 0) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '×') {
    return values.reduce((total, value) => total * value, 1) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '-') {
    if (values.length !== 2) return 'invalid';
    return Math.abs(values[0] - values[1]) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '÷') {
    if (values.length !== 2) return 'invalid';
    const hi = Math.max(values[0], values[1]);
    const lo = Math.min(values[0], values[1]);
    if (lo === 0 || hi % lo !== 0) return 'invalid';
    return hi / lo === target ? 'valid' : 'invalid';
  }
  return 'invalid';
}

function validBoardShape(board, size) {
  if (!isInt(size) || size < 2 || size > 8) return false;
  if (!Array.isArray(board) || board.length !== size) return false;
  for (let r = 0; r < size; r += 1) {
    const row = board[r];
    if (!Array.isArray(row) || row.length !== size) return false;
    for (let c = 0; c < size; c += 1) {
      const value = row[c];
      if (!isInt(value) || value < 0 || value > size) return false;
    }
  }
  return true;
}

function isValidSolution(state, size) {
  if (!state || typeof state !== 'object') return false;
  const solution = state.solution;
  if (!Array.isArray(solution) || solution.length !== size) return false;
  for (let r = 0; r < size; r += 1) {
    const row = solution[r];
    if (!Array.isArray(row) || row.length !== size) return false;
    for (let c = 0; c < size; c += 1) {
      const value = row[c];
      if (!isInt(value) || value < 1 || value > size) return false;
    }
  }
  // Latin rows/columns.
  const full = (1 << size) - 1;
  for (let unit = 0; unit < size; unit += 1) {
    let rowMask = 0;
    let colMask = 0;
    for (let k = 0; k < size; k += 1) {
      rowMask |= 1 << (solution[unit][k] - 1);
      colMask |= 1 << (solution[k][unit] - 1);
    }
    if (rowMask !== full || colMask !== full) return false;
  }
  // Cages must exist, be well-formed and all be satisfied by the solution.
  const cages = state.cages;
  if (!Array.isArray(cages) || cages.length === 0) return false;
  const seen = new Set();
  for (const cage of cages) {
    if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells) || cage.cells.length === 0) {
      return false;
    }
    for (const cell of cage.cells) {
      if (!cell || !isInt(cell.r) || !isInt(cell.c)) return false;
      if (cell.r < 0 || cell.c < 0 || cell.r >= size || cell.c >= size) return false;
      const key = cell.r * size + cell.c;
      if (seen.has(key)) return false;
      seen.add(key);
    }
    if (cageStatus(cage, solution, size) !== 'valid') return false;
  }
  return true;
}

function moveShapeOk(move, size) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return false;
  if (!isInt(move.r) || !isInt(move.c) || move.r < 0 || move.c < 0) return false;
  if (size !== null && (move.r >= size || move.c >= size)) return false;
  if (move.type === 'clear') return true;
  if (move.type === 'set') {
    if (!isInt(move.value) || move.value < 1) return false;
    if (size !== null && move.value > size) return false;
    return true;
  }
  return false;
}

function buildCageGrid(state, size) {
  const grid = Array.from({ length: size }, () => new Array(size).fill(-1));
  if (!state || !Array.isArray(state.cages)) return grid;
  for (let index = 0; index < state.cages.length; index += 1) {
    const cage = state.cages[index];
    if (!cage || !Array.isArray(cage.cells)) continue;
    for (const cell of cage.cells) {
      if (!cell || !isInt(cell.r) || !isInt(cell.c)) continue;
      if (cell.r >= 0 && cell.c >= 0 && cell.r < size && cell.c < size) {
        grid[cell.r][cell.c] = index;
      }
    }
  }
  return grid;
}

function countCandidates(setMoves, size) {
  const counts = new Map();
  for (const move of setMoves) {
    const key = move.r * size + move.c;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function decideEasy(state, size, setMoves, clearMoves, solutionOk, moves) {
  const board = state.board;
  if (solutionOk) {
    const wrongClears = [];
    for (const move of clearMoves) {
      const current = board[move.r][move.c];
      if (current !== 0 && current !== state.solution[move.r][move.c]) {
        wrongClears.push(move);
      }
    }
    if (wrongClears.length > 0) return pickRandom(wrongClears);
  }
  if (setMoves.length > 0) return pickRandom(setMoves);
  if (clearMoves.length > 0) return pickRandom(clearMoves);
  return pickRandom(moves);
}

// Fallback when the stored solution cannot be trusted: pick a move that does
// not make its cage immediately invalid, preferring the most constrained cell.
function decideConstraintFallback(state, size, setMoves, clearMoves, moves, deterministic) {
  const board = state && validBoardShape(state.board, size) ? state.board : null;
  if (board && setMoves.length > 0) {
    const cageGrid = buildCageGrid(state, size);
    const cages = Array.isArray(state.cages) ? state.cages : [];
    const safeSets = [];
    for (const move of setMoves) {
      const cageIndex = cageGrid[move.r][move.c];
      if (cageIndex === -1 || !cages[cageIndex]) {
        safeSets.push(move);
        continue;
      }
      const cage = cages[cageIndex];
      let complete = true;
      const values = [];
      for (const cell of cage.cells) {
        if (!cell || !isInt(cell.r) || !isInt(cell.c)) {
          complete = false;
          break;
        }
        if (cell.r === move.r && cell.c === move.c) values.push(move.value);
        else {
          const value = board[cell.r] && board[cell.r][cell.c];
          if (!isInt(value) || value <= 0) {
            complete = false;
            break;
          }
          values.push(value);
        }
      }
      if (!complete) {
        safeSets.push(move);
        continue;
      }
      let ok = false;
      if (cage.op === null || cage.op === undefined) {
        ok = values.length === 1 && values[0] === cage.target;
      } else if (cage.op === '+') {
        ok = values.reduce((total, value) => total + value, 0) === cage.target;
      } else if (cage.op === '×') {
        ok = values.reduce((total, value) => total * value, 1) === cage.target;
      } else if (cage.op === '-') {
        ok = values.length === 2 && Math.abs(values[0] - values[1]) === cage.target;
      } else if (cage.op === '÷') {
        const hi = values.length === 2 ? Math.max(values[0], values[1]) : 0;
        const lo = values.length === 2 ? Math.min(values[0], values[1]) : 0;
        ok = lo > 0 && hi % lo === 0 && hi / lo === cage.target;
      }
      if (ok) safeSets.push(move);
    }
    const pool = safeSets.length > 0 ? safeSets : setMoves;
    const counts = countCandidates(pool, size);
    let minCount = Infinity;
    for (const move of pool) {
      const count = counts.get(move.r * size + move.c);
      if (count < minCount) minCount = count;
    }
    const best = pool.filter((move) => counts.get(move.r * size + move.c) === minCount);
    if (deterministic) return best[0] || pool[0] || null;
    return pickRandom(best);
  }
  if (setMoves.length > 0) return deterministic ? setMoves[0] : pickRandom(setMoves);
  if (clearMoves.length > 0) return deterministic ? clearMoves[0] : pickRandom(clearMoves);
  return pickRandom(moves);
}

function decideSolutionDriven(state, size, setMoves, clearMoves, level, deterministic) {
  const board = state.board;
  const solution = state.solution;
  const wrongClears = [];
  for (const move of clearMoves) {
    const current = board[move.r][move.c];
    if (current !== 0 && current !== solution[move.r][move.c]) {
      wrongClears.push(move);
    }
  }
  if (wrongClears.length > 0) {
    if (deterministic) {
      // Prefer clearing a wrong entry that sits in an invalid completed cage.
      const cages = Array.isArray(state.cages) ? state.cages : [];
      for (let index = 0; index < cages.length; index += 1) {
        if (cageStatus(cages[index], board, size) !== 'invalid') continue;
        const match = wrongClears.find((move) =>
          cages[index].cells.some((cell) => cell.r === move.r && cell.c === move.c)
        );
        if (match) return match;
      }
      return wrongClears[0];
    }
    return pickRandom(wrongClears);
  }

  const correctSets = [];
  for (const move of setMoves) {
    if (move.value === solution[move.r][move.c]) correctSets.push(move);
  }
  if (correctSets.length === 0) {
    if (clearMoves.length > 0) return deterministic ? clearMoves[0] : pickRandom(clearMoves);
    return null;
  }

  const counts = countCandidates(setMoves, size);
  let minCount = Infinity;
  for (const move of correctSets) {
    const count = counts.get(move.r * size + move.c);
    if (count < minCount) minCount = count;
  }
  const best = correctSets.filter((move) => counts.get(move.r * size + move.c) === minCount);
  if (!deterministic) return pickRandom(best);

  // Pro: tie-break by the cage that is closest to complete, then row-major.
  const cageGrid = buildCageGrid(state, size);
  const cages = Array.isArray(state.cages) ? state.cages : [];
  const unfilledInCage = (move) => {
    const cageIndex = cageGrid[move.r][move.c];
    const cage = cageIndex >= 0 ? cages[cageIndex] : null;
    if (!cage || !Array.isArray(cage.cells)) return size * size;
    let unfilled = 0;
    for (const cell of cage.cells) {
      const value = board[cell.r] && board[cell.r][cell.c];
      if (!isInt(value) || value === 0) unfilled += 1;
    }
    return unfilled;
  };
  let chosen = best[0];
  let chosenKey = unfilledInCage(chosen) * 64 + chosen.r * size + chosen.c;
  for (let i = 1; i < best.length; i += 1) {
    const move = best[i];
    const key = unfilledInCage(move) * 64 + move.r * size + move.c;
    if (key < chosenKey) {
      chosen = move;
      chosenKey = key;
    }
  }
  return chosen;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  try {
    moves = Array.isArray(legal) ? legal.filter((move) => move && typeof move === 'object') : [];
  } catch {
    moves = [];
  }
  if (moves.length === 0) {
    try {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const computed = engine.legalMoves(state);
        if (Array.isArray(computed)) {
          moves = computed.filter((move) => move && typeof move === 'object');
        }
      }
    } catch {
      moves = [];
    }
  }
  if (moves.length === 0) return null;

  const difficulty =
    level === 'easy' || level === 'regular' || level === 'pro' ? level : 'regular';
  // seat is unused in this solo game; keep the signature symmetric and safe.
  void seat;

  try {
    const sizeCandidate = state && typeof state === 'object' ? state.size : null;
    const size =
      isInt(sizeCandidate) && sizeCandidate >= 2 && sizeCandidate <= 8 ? sizeCandidate : null;
    const validMoves = moves.filter((move) => moveShapeOk(move, size));
    if (validMoves.length === 0) return moves[0] || null;

    const setMoves = validMoves.filter((move) => move.type === 'set');
    const clearMoves = validMoves.filter((move) => move.type === 'clear');

    const stateOk =
      state &&
      typeof state === 'object' &&
      size !== null &&
      validBoardShape(state.board, size) &&
      (state.status === undefined || state.status === 'playing');

    let chosen = null;
    if (difficulty === 'easy') {
      if (stateOk) {
        const solutionOk = isValidSolution(state, size);
        chosen = decideEasy(state, size, setMoves, clearMoves, solutionOk, validMoves);
      } else {
        chosen = pickRandom(setMoves.length > 0 ? setMoves : validMoves);
      }
    } else if (stateOk && isValidSolution(state, size)) {
      chosen = decideSolutionDriven(
        state,
        size,
        setMoves,
        clearMoves,
        difficulty,
        difficulty === 'pro'
      );
    } else if (stateOk) {
      chosen = decideConstraintFallback(
        state,
        size,
        setMoves,
        clearMoves,
        validMoves,
        difficulty === 'pro'
      );
    } else {
      chosen = difficulty === 'pro'
        ? setMoves[0] || validMoves[0] || null
        : pickRandom(setMoves.length > 0 ? setMoves : validMoves);
    }

    if (chosen && validMoves.includes(chosen)) return chosen;
    if (chosen && moves.includes(chosen)) return chosen;
  } catch {
    // Fall through to a random legal move.
  }

  try {
    const valid = moves.filter((move) => move && typeof move === 'object');
    return pickRandom(valid) || moves[0] || null;
  } catch {
    return moves[0] || null;
  }
}

export const chooseKenkenMove = chooseMove;
export default chooseMove;
