// Gem Miner AI. Strictly uses visible information: callers pass the output of
// gemMiner.visibleState(state) (seed removed, hidden mine/adjacent zeroed).
// Only reveal moves are returned unless no reveal exists, which avoids flag
// loops where the turn does not change.

import { visibleState } from '../games/gem-miner.js';
import { randomChoice, clamp } from './util.js';

function neighborsOf(index, size) {
  const row = Math.floor(index / size);
  const col = index % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      out.push(r * size + c);
    }
  }
  return out;
}

function buildConstraints(visible) {
  const size = visible.size;
  const board = visible.board;
  const constraints = [];
  let flaggedTotal = 0;
  const hiddenUnflagged = [];
  for (let i = 0; i < board.length; i += 1) {
    const cell = board[i];
    if (cell.revealed) continue;
    if (cell.flagged) flaggedTotal += 1;
    else hiddenUnflagged.push(i);
  }

  for (let i = 0; i < board.length; i += 1) {
    const cell = board[i];
    if (!cell.revealed) continue;
    const neighbors = neighborsOf(i, size);
    const cells = [];
    let flags = 0;
    for (const n of neighbors) {
      const neighbor = board[n];
      if (neighbor.revealed) continue;
      if (neighbor.flagged) flags += 1;
      else cells.push(n);
    }
    if (cells.length === 0) continue;
    const mines = clamp(cell.adjacent - flags, 0, cells.length);
    constraints.push({ cells, mines });
  }
  return { constraints, flaggedTotal, hiddenUnflagged };
}

// Propagation + subset/difference deduction. Returns forced safe/mine sets and
// the reduced constraints (known safe/mine removed).
function deduce(visible) {
  const { constraints: raw, flaggedTotal, hiddenUnflagged } = buildConstraints(visible);
  let constraints = raw.map((c) => ({ cells: c.cells.slice(), mines: c.mines }));
  const safe = new Set();
  const mines = new Set();

  const globalRemaining = clamp(
    visible.minesTotal - flaggedTotal,
    0,
    hiddenUnflagged.length
  );

  const propagate = () => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const c of constraints) {
        let remainingMines = c.mines;
        const nextCells = [];
        for (const cell of c.cells) {
          if (mines.has(cell)) remainingMines -= 1;
          else if (!safe.has(cell)) nextCells.push(cell);
        }
        c.cells = nextCells;
        c.mines = clamp(remainingMines, 0, c.cells.length);
        if (c.cells.length === 0) continue;
        if (c.mines === 0) {
          for (const cell of c.cells) {
            if (!safe.has(cell)) {
              safe.add(cell);
              changed = true;
            }
          }
        } else if (c.mines === c.cells.length) {
          for (const cell of c.cells) {
            if (!mines.has(cell)) {
              mines.add(cell);
              changed = true;
            }
          }
        }
      }
    }
  };

  const subsetLogic = () => {
    let changed = false;
    for (let i = 0; i < constraints.length; i += 1) {
      const a = constraints[i];
      if (a.cells.length === 0) continue;
      const setA = new Set(a.cells);
      for (let j = 0; j < constraints.length; j += 1) {
        if (i === j) continue;
        const b = constraints[j];
        if (b.cells.length <= a.cells.length) continue;
        let subset = true;
        for (const cell of a.cells) {
          if (!b.cells.includes(cell)) {
            subset = false;
            break;
          }
        }
        if (!subset) continue;
        const diff = b.cells.filter((cell) => !setA.has(cell));
        const diffMines = b.mines - a.mines;
        if (diffMines < 0 || diffMines > diff.length) continue;
        if (diffMines === 0) {
          for (const cell of diff) {
            if (!safe.has(cell)) {
              safe.add(cell);
              changed = true;
            }
          }
        } else if (diffMines === diff.length) {
          for (const cell of diff) {
            if (!mines.has(cell)) {
              mines.add(cell);
              changed = true;
            }
          }
        }
      }
    }
    return changed;
  };

  // Global mine-count constraint over all hidden unflagged cells.
  const globalConstraint = {
    cells: hiddenUnflagged.slice(),
    mines: globalRemaining,
    global: true
  };
  constraints.push(globalConstraint);

  for (let round = 0; round < 8; round += 1) {
    propagate();
    if (!subsetLogic()) break;
  }
  propagate();

  const localConstraints = constraints
    .filter((c) => !c.global && c.cells.length > 0)
    .map((c) => ({ cells: c.cells, mines: c.mines }));

  return {
    safe,
    mines,
    constraints: localConstraints,
    flaggedTotal,
    hiddenUnflagged,
    globalRemaining
  };
}

function bestByRisk(candidates) {
  if (candidates.length === 0) return null;
  let minRisk = Infinity;
  for (const item of candidates) {
    if (item.risk < minRisk) minRisk = item.risk;
  }
  const best = candidates
    .filter((item) => item.risk <= minRisk + 1e-9)
    .map((item) => item.index);
  return randomChoice(best);
}

function riskHeuristic(visible, revealIndices, excludeSet) {
  const { constraints, flaggedTotal, hiddenUnflagged } = buildConstraints(visible);
  const totalFlags = flaggedTotal;
  const remaining = clamp(visible.minesTotal - totalFlags, 0, hiddenUnflagged.length);
  const baseline = hiddenUnflagged.length > 0 ? remaining / hiddenUnflagged.length : 0;
  const candidates = [];
  for (const index of revealIndices) {
    if (excludeSet && excludeSet.has(index)) continue;
    let maxRatio = -1;
    let sumRatio = 0;
    let count = 0;
    for (const c of constraints) {
      if (!c.cells.includes(index)) continue;
      const ratio = c.cells.length > 0 ? c.mines / c.cells.length : 0;
      if (ratio > maxRatio) maxRatio = ratio;
      sumRatio += ratio;
      count += 1;
    }
    let risk;
    if (count === 0) {
      risk = baseline;
    } else {
      risk = Math.max(maxRatio, sumRatio / count);
    }
    candidates.push({ index, risk });
  }
  return bestByRisk(candidates);
}

// Exact enumeration over connected frontier components (small components only).
function probabilityDeduction(visible, revealIndices, deductions) {
  const { safe, mines, constraints } = deductions;
  const board = visible.board;
  const revealSet = new Set(revealIndices);
  const unknown = revealIndices.filter((i) => !safe.has(i) && !mines.has(i));
  if (unknown.length === 0) return null;

  // Reduced constraints over unknown cells.
  const reduced = [];
  const frontierSet = new Set();
  for (const c of constraints) {
    let m = c.mines;
    const cells = [];
    for (const cell of c.cells) {
      if (mines.has(cell)) m -= 1;
      else if (safe.has(cell)) continue;
      else if (!board[cell].revealed && !board[cell].flagged) {
        cells.push(cell);
        frontierSet.add(cell);
      }
    }
    if (cells.length === 0) continue;
    m = clamp(m, 0, cells.length);
    reduced.push({ cells, mines: m });
  }

  // Union-find-ish grouping of frontier cells sharing constraints.
  const cellToConstraints = new Map();
  for (let ci = 0; ci < reduced.length; ci += 1) {
    for (const cell of reduced[ci].cells) {
      if (!cellToConstraints.has(cell)) cellToConstraints.set(cell, []);
      cellToConstraints.get(cell).push(ci);
    }
  }
  const visitedConstraints = new Set();
  const visitedCells = new Set();
  const riskByCell = new Map();
  let expectedFrontierMines = 0;
  let frontierValid = true;

  for (let ci = 0; ci < reduced.length; ci += 1) {
    if (visitedConstraints.has(ci)) continue;
    const compConstraints = [];
    const compCells = [];
    const stack = [ci];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (visitedConstraints.has(cur)) continue;
      visitedConstraints.add(cur);
      compConstraints.push(reduced[cur]);
      for (const cell of reduced[cur].cells) {
        if (!visitedCells.has(cell)) {
          visitedCells.add(cell);
          compCells.push(cell);
          for (const nextCi of cellToConstraints.get(cell) || []) {
            if (!visitedConstraints.has(nextCi)) stack.push(nextCi);
          }
        }
      }
    }

    const n = compCells.length;
    const indexOf = new Map(compCells.map((cell, idx) => [cell, idx]));
    if (n <= 14) {
      const constMasks = compConstraints.map((c) => {
        let mask = 0;
        for (const cell of c.cells) mask |= 1 << indexOf.get(cell);
        return { mask, mines: c.mines };
      });
      const counts = new Array(n).fill(0);
      let valid = 0;
      const total = 1 << n;
      for (let mask = 0; mask < total; mask += 1) {
        let ok = true;
        for (const cm of constMasks) {
          let bits = mask & cm.mask;
          let pop = 0;
          while (bits) {
            bits &= bits - 1;
            pop += 1;
          }
          if (pop !== cm.mines) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        valid += 1;
        for (let b = 0; b < n; b += 1) {
          if (mask & (1 << b)) counts[b] += 1;
        }
      }
      if (valid > 0) {
        for (let b = 0; b < n; b += 1) {
          const p = counts[b] / valid;
          riskByCell.set(compCells[b], p);
          expectedFrontierMines += p;
        }
        continue;
      }
    }

    // Fallback for large/inconsistent components: use constraint ratios.
    frontierValid = false;
    for (const cell of compCells) {
      let maxRatio = 0;
      for (const c of compConstraints) {
        if (!c.cells.includes(cell)) continue;
        const ratio = c.mines / c.cells.length;
        if (ratio > maxRatio) maxRatio = ratio;
      }
      riskByCell.set(cell, maxRatio);
      expectedFrontierMines += maxRatio;
    }
  }

  const unknownRemaining = clamp(
    visible.minesTotal - deductions.flaggedTotal - mines.size,
    0,
    unknown.length
  );
  const interiorCells = unknown.filter((i) => !frontierSet.has(i));
  const interiorRisk =
    interiorCells.length > 0
      ? clamp((unknownRemaining - expectedFrontierMines) / interiorCells.length, 0, 1)
      : 0;

  const candidates = [];
  for (const index of unknown) {
    let risk;
    if (riskByCell.has(index)) risk = riskByCell.get(index);
    else risk = interiorRisk;
    candidates.push({ index, risk });
  }
  if (!frontierValid) {
    // Still use exact/ratio risks where available; interior estimate is a guess.
  }
  return bestByRisk(candidates);
}

export function chooseGemMinerMove(state, difficulty, seat, legal) {
  // Sanitize via the engine's visibleState; never inspect hidden mine/seed data.
  const visible = visibleState(state);
  if (visible.status === 'finished') return null;

  const board = visible.board;
  const total = visible.size * visible.size;
  const hiddenUnflagged = [];
  for (let i = 0; i < total; i += 1) {
    const cell = board[i];
    if (!cell.revealed && !cell.flagged) hiddenUnflagged.push(i);
  }

  // Map engine legal reveal moves (preserve engine move objects).
  const revealMoves = legal.filter((m) => m && m.type === 'reveal');
  const revealByIndex = new Map();
  for (const m of revealMoves) {
    if (hiddenUnflagged.includes(m.index)) revealByIndex.set(m.index, m);
  }
  const revealIndices = hiddenUnflagged.filter((i) => revealByIndex.has(i));

  if (revealIndices.length === 0) {
    // Unusual state (all hidden cells flagged): toggle a flag to progress.
    return randomChoice(legal);
  }

  if (difficulty === 'easy') {
    return revealByIndex.get(randomChoice(revealIndices));
  }

  if (!visible.minesPlaced) {
    return revealByIndex.get(randomChoice(revealIndices));
  }

  const deductions = deduce(visible);
  const forcedSafe = revealIndices.filter((i) => deductions.safe.has(i));
  if (forcedSafe.length > 0) {
    return revealByIndex.get(randomChoice(forcedSafe));
  }

  if (difficulty === 'regular') {
    const choice = riskHeuristic(visible, revealIndices, deductions.mines);
    return revealByIndex.get(choice ?? randomChoice(revealIndices));
  }

  // Pro: avoid forced mines, then use exact component probabilities when small.
  const choice = probabilityDeduction(visible, revealIndices, deductions);
  if (choice !== null && revealByIndex.has(choice)) {
    return revealByIndex.get(choice);
  }
  const fallback = riskHeuristic(visible, revealIndices, deductions.mines);
  return revealByIndex.get(fallback ?? randomChoice(revealIndices));
}
