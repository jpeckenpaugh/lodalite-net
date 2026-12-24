// Sudoku AI — pure, DOM-free, never throws, always returns an exact legal
// move from `legal` (or null when there are no legal moves).
//
// Difficulty tiers:
//   easy    — random legal `set` move (falling back to any legal move when no
//             placement exists); makes mistakes and may need erasing later.
//   regular — uses the puzzle's unique solution when it is valid: clears wrong
//             user entries first, then places solution values (random tie-break).
//             Falls back to a legal placement when no valid solution is present.
//   pro     — deterministic solver: clears wrong entries, then fills the empty
//             cell with the fewest legal candidates (MRV) with its solution
//             value; constraint-MRV fallback when no valid solution is present.
//
// Typical decision latency is microseconds (<1ms).

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isObjectiveGrid(grid, complete) {
  if (!Array.isArray(grid) || grid.length !== 9) return false;
  for (let r = 0; r < 9; r += 1) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length !== 9) return false;
    for (let c = 0; c < 9; c += 1) {
      const v = row[c];
      if (!isInt(v)) return false;
      if (complete ? v < 1 || v > 9 : v < 0 || v > 9) return false;
    }
  }
  return true;
}

function validCompleteSolution(solution) {
  if (!isObjectiveGrid(solution, true)) return false;
  for (let unit = 0; unit < 9; unit += 1) {
    let rowMask = 0;
    let colMask = 0;
    let boxMask = 0;
    const br = ((unit / 3) | 0) * 3;
    const bc = (unit % 3) * 3;
    for (let k = 0; k < 9; k += 1) {
      rowMask |= 1 << (solution[unit][k] - 1);
      colMask |= 1 << (solution[k][unit] - 1);
      const boxRow = br + ((k / 3) | 0);
      const boxCol = bc + (k % 3);
      boxMask |= 1 << (solution[boxRow][boxCol] - 1);
    }
    if (rowMask !== 0x1ff || colMask !== 0x1ff || boxMask !== 0x1ff) return false;
  }
  return true;
}

function solutionMatchesGivens(solution, givens) {
  if (!isObjectiveGrid(givens, false)) return false;
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const g = givens[r][c];
      if (g !== 0 && g !== solution[r][c]) return false;
    }
  }
  return true;
}

function moveShapeOk(move) {
  if (!move || typeof move !== 'object') return false;
  if (!isInt(move.r) || move.r < 0 || move.r > 8) return false;
  if (!isInt(move.c) || move.c < 0 || move.c > 8) return false;
  if (move.type === 'clear') return true;
  if (move.type === 'set') return isInt(move.value) && move.value >= 1 && move.value <= 9;
  return false;
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const idx = Math.floor(Math.random() * list.length);
  return list[idx >= 0 && idx < list.length ? idx : 0];
}

function boardValueAt(board, r, c) {
  if (!Array.isArray(board) || !Array.isArray(board[r])) return 0;
  const v = board[r][c];
  return isInt(v) ? v : 0;
}

// Greedy constraint placement used when no valid solution is available.
function constraintMove(setMoves, clearMoves, deterministic) {
  if (setMoves.length === 0) {
    if (clearMoves.length === 0) return null;
    return deterministic ? clearMoves[0] : pickRandom(clearMoves);
  }
  const byCell = new Map();
  for (const move of setMoves) {
    const key = move.r * 9 + move.c;
    let group = byCell.get(key);
    if (!group) {
      group = [];
      byCell.set(key, group);
    }
    group.push(move);
  }
  let bestGroup = null;
  for (const group of byCell.values()) {
    if (
      bestGroup === null ||
      group.length < bestGroup.length ||
      (group.length === bestGroup.length && group[0].r * 9 + group[0].c < bestGroup[0].r * 9 + bestGroup[0].c)
    ) {
      bestGroup = group;
    }
  }
  if (!bestGroup) return null;
  if (!deterministic) return pickRandom(bestGroup);
  let best = bestGroup[0];
  for (const move of bestGroup) {
    if (move.value < best.value) best = move;
  }
  return best;
}

function decide(state, level, validMoves) {
  const setMoves = [];
  const clearMoves = [];
  for (const move of validMoves) {
    if (move.type === 'set') setMoves.push(move);
    else if (move.type === 'clear') clearMoves.push(move);
  }

  const obj = state && typeof state === 'object' ? state : {};
  const board = obj.board;
  const givens = obj.givens || obj.puzzle;
  const solution = obj.solution;
  const deterministic = level === 'pro';

  const haveSolution =
    validCompleteSolution(solution) &&
    solutionMatchesGivens(solution, givens) &&
    isObjectiveGrid(board, false);

  const wrongClears = [];
  if (haveSolution) {
    for (const move of clearMoves) {
      const current = boardValueAt(board, move.r, move.c);
      if (current !== 0 && current !== solution[move.r][move.c]) wrongClears.push(move);
    }
  }

  // Easy: random legal placement, but erase known mistakes before placing
  // again. This keeps mistakes genuine while ensuring easy games terminate
  // (correct entries never need to be erased and progress is monotone).
  if (level === 'easy') {
    if (wrongClears.length > 0) return pickRandom(wrongClears);
    if (setMoves.length > 0) return pickRandom(setMoves);
    return pickRandom(clearMoves.length > 0 ? clearMoves : validMoves);
  }

  if (haveSolution) {
    if (wrongClears.length > 0) {
      return deterministic ? wrongClears[0] : pickRandom(wrongClears);
    }

    const correctSets = [];
    for (const move of setMoves) {
      if (move.value === solution[move.r][move.c]) correctSets.push(move);
    }
    if (correctSets.length > 0) {
      if (deterministic) {
        // MRV: prefer the empty cell with the fewest legal candidates.
        const counts = new Map();
        for (const move of setMoves) {
          const key = move.r * 9 + move.c;
          counts.set(key, (counts.get(key) || 0) + 1);
        }
        let best = correctSets[0];
        let bestCount = counts.get(best.r * 9 + best.c);
        for (const move of correctSets) {
          const count = counts.get(move.r * 9 + move.c);
          if (count < bestCount) {
            best = move;
            bestCount = count;
          }
        }
        return best;
      }
      return pickRandom(correctSets);
    }
    // No solution placement legal yet; clear any remaining filled user cell.
    if (clearMoves.length > 0) {
      return deterministic ? clearMoves[0] : pickRandom(clearMoves);
    }
  }

  const fallback = constraintMove(setMoves, clearMoves, deterministic);
  if (fallback) return fallback;
  return pickRandom(validMoves);
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  try {
    moves = Array.isArray(legal) ? legal.filter((m) => m && typeof m === 'object') : [];
  } catch {
    moves = [];
  }
  if (moves.length === 0) {
    try {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const computed = engine.legalMoves(state);
        if (Array.isArray(computed)) moves = computed.filter((m) => m && typeof m === 'object');
      }
    } catch {
      moves = [];
    }
  }
  if (moves.length === 0) return null;

  const difficulty = level === 'easy' || level === 'regular' || level === 'pro' ? level : 'regular';
  // Seat is unused in this solo game; keep the signature symmetric and safe.
  void seat;

  try {
    const validMoves = moves.filter(moveShapeOk);
    if (validMoves.length === 0) return moves[0] || null;
    const chosen = decide(state, difficulty, validMoves);
    if (chosen && moves.includes(chosen)) return chosen;
    if (chosen && validMoves.includes(chosen)) return chosen;
  } catch {
    // Fall through to a random legal move.
  }

  try {
    return pickRandom(moves) || moves[0] || null;
  } catch {
    return moves[0] || null;
  }
}

export const chooseSudokuMove = chooseMove;
export default chooseMove;
