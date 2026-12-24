// KenKen (Calcudoku) — pure, DOM-free, JSON-serializable solo puzzle engine.
//
// One player (seat 0) fills an N x N Latin square (each row and column uses
// 1..N exactly once). The grid is partitioned into connected arithmetic cages:
//   { cells: [{r,c}, ...], op: '+'|'-'|'×'|'÷'|null, target: number }
//   - single-cell cage: op === null, target is the required value (1..N)
//   - '-' and '÷' cages always have exactly two cells; target is the absolute
//     difference / the larger divided by the smaller (integer)
//   - '+' and '×' cages may have any size; target is the sum / product
//
// Difficulty tiers (size is fixed per difficulty):
//   easy    — 4x4 grid, cages up to 3 cells, up to 2 single-cell cages
//   regular — 6x6 grid (default), cages up to 4 cells, up to 1 single-cell cage
//   pro     — 6x6 grid, harder cage mix (larger cages / more × and ÷), no
//             forced single-cell cages when avoidable
//
// Every puzzle is generated deterministically from seed + round + difficulty:
// a random Latin square is partitioned into connected cages, then an
// independent backtracking solver verifies the cage puzzle has exactly ONE
// solution (the generating grid). If a candidate is ambiguous, cages are
// peeled apart (adding constraints) and retried; the solver also keeps the
// generating Latin square as a guaranteed solution at every step.
//
// State (JSON-safe):
//   game:'kenken', turn:0, status:'playing'|'finished', winner:null|0|1,
//   result:null|'solved'|'stuck', winnerLabel, round, moveCount, seed,
//   difficulty, size, cages, solution (NxN 1..N), board (NxN, 0 = blank),
//   lastMove, selected:null
//
// Moves (plain objects):
//   { type:'set', r, c, value }  place 1..N on an empty cell without a row or
//                                column conflict (cage arithmetic is checked
//                                by the UI/AI, not enforced as a move filter)
//   { type:'clear', r, c }       erase a filled cell
// `legalMoves` enumerates, row-major: for a filled cell a `clear` move; for an
// empty cell every `set` value 1..N that does not conflict with its row/column.
//
// Finishing:
//   board equals solution        -> status:'finished', winner:0,
//                                   result:'solved', winnerLabel:'Puzzle solved'
//   no legal moves and unsolved  -> status:'finished', winner:1,
//                                   result:'stuck', winnerLabel:'Stuck'
// (Because every filled cell can always be cleared, the stuck branch is a
// defensive invariant for this rule set rather than a reachable normal state.)
//
// createState(round = 1, options = {}) accepts `{ seed, difficulty }`.
// Other options are ignored. Invalid round/options/seed/difficulty throw.

export const GAME_ID = 'kenken';
export const DIFFICULTIES = Object.freeze(['easy', 'regular', 'pro']);
export const DIFFICULTY_SIZES = Object.freeze({ easy: 4, regular: 6, pro: 6 });
export const DIFFICULTY_SPECS = Object.freeze({
  easy: Object.freeze({ size: 4, maxCage: 3, maxSingles: 2, attempts: 100, refinements: 8 }),
  regular: Object.freeze({ size: 6, maxCage: 4, maxSingles: 1, attempts: 60, refinements: 5 }),
  pro: Object.freeze({ size: 6, maxCage: 4, maxSingles: 0, attempts: 60, refinements: 6 })
});
export const OPS = Object.freeze(['+', '-', '×', '÷']);

const OP_DISPLAY = { '+': '+', '-': '−', '×': '×', '÷': '÷' };

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

// Popcount for candidate masks up to 8 bits (supports sizes up to 8).
const POP = new Uint8Array(256);
const BIT_VALUE = new Uint8Array(256);
for (let mask = 1; mask < 256; mask += 1) {
  POP[mask] = POP[mask >> 1] + (mask & 1);
}
for (let value = 1; value <= 8; value += 1) {
  BIT_VALUE[1 << (value - 1)] = value;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed);
  }
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function mixSeed(seed, round, difficulty) {
  let mixed = (seed ^ Math.imul(round >>> 0, 0x9e3779b9)) >>> 0;
  mixed = (mixed ^ Math.imul(hashString(difficulty), 0x85ebca6b)) >>> 0;
  mixed = (mixed ^ (mixed >>> 16)) >>> 0;
  return mixed >>> 0;
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function weightedPick(entries, rand) {
  // entries: [[value, weight], ...]
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = rand() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return entries[entries.length - 1][0];
}

/* ------------------------------ Geometry -------------------------------- */

function inBounds(size, r, c) {
  return r >= 0 && c >= 0 && r < size && c < size;
}

function cellKey(r, c, size) {
  return r * size + c;
}

function sortCells(cells) {
  return cells
    .slice()
    .sort((a, b) => a.r - b.r || a.c - b.c);
}

function connectedComponents(cells, size) {
  const remaining = new Set(cells.map((cell) => cellKey(cell.r, cell.c, size)));
  const byKey = new Map(cells.map((cell) => [cellKey(cell.r, cell.c, size), cell]));
  const components = [];
  while (remaining.size > 0) {
    const firstKey = remaining.values().next().value;
    remaining.delete(firstKey);
    const start = byKey.get(firstKey);
    const component = [start];
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.pop();
      for (const [dr, dc] of DIRS) {
        const nr = current.r + dr;
        const nc = current.c + dc;
        const nk = cellKey(nr, nc, size);
        if (!remaining.has(nk)) continue;
        remaining.delete(nk);
        const next = byKey.get(nk);
        component.push(next);
        queue.push(next);
      }
    }
    components.push(sortCells(component));
  }
  return components;
}

/* --------------------------- Latin square gen --------------------------- */

function buildLatinSquare(size, rand) {
  const grid = Array.from({ length: size }, () => new Array(size).fill(0));
  const rowMask = new Int32Array(size);
  const colMask = new Int32Array(size);
  const fullMask = (1 << size) - 1;
  let nodes = 0;
  const nodeLimit = 20000;

  function search() {
    nodes += 1;
    if (nodes > nodeLimit) return false;
    let bestR = -1;
    let bestC = -1;
    let bestMask = 0;
    let bestCount = size + 1;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (grid[r][c] !== 0) continue;
        const avail = fullMask & ~(rowMask[r] | colMask[c]);
        if (avail === 0) return false;
        const count = POP[avail];
        if (count < bestCount || (count === bestCount && rand() < 0.35)) {
          bestCount = count;
          bestR = r;
          bestC = c;
          bestMask = avail;
          if (count === 1) break;
        }
      }
      if (bestCount === 1 && bestR !== -1) break;
    }
    if (bestR === -1) return true;

    const bits = [];
    let mask = bestMask;
    while (mask) {
      const bit = mask & -mask;
      mask ^= bit;
      bits.push(bit);
    }
    shuffle(bits, rand);
    for (const bit of bits) {
      const value = BIT_VALUE[bit];
      grid[bestR][bestC] = value;
      rowMask[bestR] |= bit;
      colMask[bestC] |= bit;
      if (search()) return true;
      grid[bestR][bestC] = 0;
      rowMask[bestR] ^= bit;
      colMask[bestC] ^= bit;
      if (nodes > nodeLimit) return false;
    }
    return false;
  }

  if (search()) return grid;

  // Deterministic fallback: permuted cyclic Latin square (always valid).
  const symbols = shuffle(Array.from({ length: size }, (_, i) => i + 1), rand);
  const rowOrder = shuffle(Array.from({ length: size }, (_, i) => i), rand);
  const colOrder = shuffle(Array.from({ length: size }, (_, i) => i), rand);
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      grid[r][c] = symbols[(rowOrder[r] + colOrder[c]) % size];
    }
  }
  return grid;
}

/* ----------------------------- Cage building ---------------------------- */

function pickCageSize(spec, rand) {
  if (spec.size === 4) {
    return weightedPick(
      [
        [1, 1],
        [2, 4],
        [3, 4]
      ],
      rand
    );
  }
  if (spec.maxCage <= 3) {
    return weightedPick(
      [
        [1, 1],
        [2, 4],
        [3, 4]
      ],
      rand
    );
  }
  // 6x6 regular/pro: cages of 2, 3 and 4 dominate.
  return weightedPick(
    [
      [1, 1],
      [2, 4],
      [3, 4],
      [4, 3]
    ],
    rand
  );
}

function buildCagePartition(size, spec, rand) {
  const cageOf = Array.from({ length: size }, () => new Int16Array(size).fill(-1));
  const allCells = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) allCells.push({ r, c });
  }
  shuffle(allCells, rand);
  let cages = [];
  for (const cell of allCells) {
    if (cageOf[cell.r][cell.c] !== -1) continue;
    const index = cages.length;
    const targetSize = pickCageSize(spec, rand);
    const cells = [{ r: cell.r, c: cell.c }];
    cageOf[cell.r][cell.c] = index;
    while (cells.length < targetSize) {
      const frontier = [];
      const seen = new Set();
      for (const member of cells) {
        for (const [dr, dc] of DIRS) {
          const nr = member.r + dr;
          const nc = member.c + dc;
          if (!inBounds(size, nr, nc)) continue;
          if (cageOf[nr][nc] !== -1) continue;
          const key = nr * size + nc;
          if (seen.has(key)) continue;
          seen.add(key);
          frontier.push({ r: nr, c: nc });
        }
      }
      if (frontier.length === 0) break;
      const next = frontier[Math.floor(rand() * frontier.length)];
      cageOf[next.r][next.c] = index;
      cells.push(next);
    }
    cages.push(cells);
  }

  // Merge surplus single-cell cages into adjacent cages when possible.
  const countSingles = () => cages.filter((cells) => cells.length === 1).length;
  let guard = 0;
  while (countSingles() > spec.maxSingles && guard < size * size) {
    guard += 1;
    const singleIndices = [];
    for (let i = 0; i < cages.length; i += 1) {
      if (cages[i].length === 1) singleIndices.push(i);
    }
    if (singleIndices.length === 0) break;
    shuffle(singleIndices, rand);
    let merged = false;
    for (const singleIndex of singleIndices) {
      const single = cages[singleIndex][0];
      const neighbors = new Set();
      for (const [dr, dc] of DIRS) {
        const nr = single.r + dr;
        const nc = single.c + dc;
        if (!inBounds(size, nr, nc)) continue;
        const neighborIndex = cageOf[nr][nc];
        if (neighborIndex === singleIndex || neighborIndex < 0) continue;
        if (cages[neighborIndex] && cages[neighborIndex].length < spec.maxCage) {
          neighbors.add(neighborIndex);
        }
      }
      if (neighbors.size === 0) continue;
      const candidates = [...neighbors];
      const chosen = candidates[Math.floor(rand() * candidates.length)];
      cages[chosen].push(single);
      cages = cages.filter((_, i) => i !== singleIndex);
      // Rebuild cageOf after removal (indices shift).
      for (let r = 0; r < size; r += 1) cageOf[r].fill(-1);
      for (let i = 0; i < cages.length; i += 1) {
        for (const member of cages[i]) cageOf[member.r][member.c] = i;
      }
      merged = true;
      break;
    }
    if (!merged) break;
  }
  return cages.map((cells) => sortCells(cells));
}

function makeCage(cells, solution, difficulty, rand, excludeOp = null) {
  const sorted = sortCells(cells);
  const values = sorted.map((cell) => solution[cell.r][cell.c]);
  if (sorted.length === 1) {
    return { cells: sorted, op: null, target: values[0] };
  }
  if (sorted.length === 2) {
    const [a, b] = values;
    const options = [
      ['+', a + b, difficulty === 'easy' ? 4 : difficulty === 'regular' ? 3 : 2],
      ['-', Math.abs(a - b), difficulty === 'easy' ? 3 : 2]
    ];
    const multWeight = difficulty === 'easy' ? 2 : difficulty === 'regular' ? 2 : 3;
    options.push(['×', a * b, multWeight]);
    if (a !== b && Math.max(a, b) % Math.min(a, b) === 0) {
      const divWeight = difficulty === 'easy' ? 1 : difficulty === 'regular' ? 1 : 2;
      options.push(['÷', Math.max(a, b) / Math.min(a, b), divWeight]);
    }
    let pool = options.filter(([name]) => name !== excludeOp);
    if (pool.length === 0) pool = options;
    const op = weightedPick(
      pool.map(([name, , weight]) => [name, weight]),
      rand
    );
    const chosen = options.find(([name]) => name === op);
    return { cells: sorted, op, target: chosen[1] };
  }
  const sum = values.reduce((total, value) => total + value, 0);
  const product = values.reduce((total, value) => total * value, 1);
  const plusWeight = difficulty === 'pro' ? 2 : 3;
  const timesWeight = difficulty === 'pro' ? 3 : 2;
  let pool = [
    ['+', plusWeight],
    ['×', timesWeight]
  ].filter(([name]) => name !== excludeOp);
  if (pool.length === 0) pool = [['+', plusWeight]];
  const op = weightedPick(pool, rand);
  return { cells: sorted, op, target: op === '+' ? sum : product };
}

/* ------------------------------- Solver ---------------------------------- */

// Counts solutions (up to `limit`) for a KenKen cage puzzle. Optionally
// captures the first solution as an N x N grid. Returns { count, solution }.
export function countSolutions(size, cages, limit = 2, capture = false) {
  if (!isInt(size) || size < 1 || size > 8) return { count: 0, solution: null };
  if (!Array.isArray(cages)) return { count: 0, solution: null };
  const total = size * size;
  const fullMask = (1 << size) - 1;
  const grid = new Int8Array(total);
  const rowMask = new Int32Array(size);
  const colMask = new Int32Array(size);
  const cageCells = [];
  const cageOps = [];
  const cageTargets = [];
  const cageOfCell = new Int16Array(total).fill(-1);

  for (const cage of cages) {
    if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells)) {
      return { count: 0, solution: null };
    }
    const index = cageCells.length;
    const cells = [];
    for (const cell of cage.cells) {
      if (!cell || !isInt(cell.r) || !isInt(cell.c)) return { count: 0, solution: null };
      if (!inBounds(size, cell.r, cell.c)) return { count: 0, solution: null };
      const flat = cell.r * size + cell.c;
      if (cageOfCell[flat] !== -1) return { count: 0, solution: null };
      cageOfCell[flat] = index;
      cells.push(flat);
    }
    if (cells.length === 0) return { count: 0, solution: null };
    const op = cage.op === undefined ? null : cage.op;
    if (op !== null && op !== '+' && op !== '-' && op !== '×' && op !== '÷') {
      return { count: 0, solution: null };
    }
    if ((op === '-' || op === '÷') && cells.length !== 2) {
      return { count: 0, solution: null };
    }
    if (op === null && cells.length !== 1) return { count: 0, solution: null };
    if (!isInt(cage.target) || cage.target < 0) return { count: 0, solution: null };
    if (op === null && (cage.target < 1 || cage.target > size)) {
      return { count: 0, solution: null };
    }
    cageCells.push(cells);
    cageOps.push(op);
    cageTargets.push(cage.target);
  }
  if (cageCells.length === 0) return { count: 0, solution: null };
  for (let flat = 0; flat < total; flat += 1) {
    if (cageOfCell[flat] === -1) return { count: 0, solution: null };
  }

  function cageFeasible(index) {
    const cells = cageCells[index];
    const op = cageOps[index];
    const target = cageTargets[index];
    let assigned = 0;
    let sum = 0;
    let product = 1;
    let first = 0;
    let second = 0;
    for (let i = 0; i < cells.length; i += 1) {
      const value = grid[cells[i]];
      if (value === 0) continue;
      assigned += 1;
      sum += value;
      product *= value;
      if (assigned === 1) first = value;
      else if (assigned === 2) second = value;
    }
    const remaining = cells.length - assigned;
    if (op === '+') {
      if (sum + remaining > target) return false;
      if (sum + remaining * size < target) return false;
      return remaining > 0 ? true : sum === target;
    }
    if (op === '×') {
      if (product > target) return false;
      if (target % product !== 0) return false;
      if (remaining === 0) return product === target;
      if (product * size ** remaining < target) return false;
      return true;
    }
    if (op === '-') {
      if (remaining > 0) return true;
      return Math.abs(first - second) === target;
    }
    if (op === '÷') {
      if (remaining > 0) return true;
      const hi = Math.max(first, second);
      const lo = Math.min(first, second);
      return lo !== 0 && hi % lo === 0 && hi / lo === target;
    }
    return false;
  }

  // Pre-place single-cell cages.
  for (let i = 0; i < cageCells.length; i += 1) {
    if (cageOps[i] !== null) continue;
    const flat = cageCells[i][0];
    const r = (flat / size) | 0;
    const c = flat % size;
    const value = cageTargets[i];
    const bit = 1 << (value - 1);
    if ((rowMask[r] | colMask[c]) & bit) return { count: 0, solution: null };
    grid[flat] = value;
    rowMask[r] |= bit;
    colMask[c] |= bit;
  }
  for (let i = 0; i < cageCells.length; i += 1) {
    if (cageOps[i] === null) continue;
    if (!cageFeasible(i)) return { count: 0, solution: null };
  }

  let count = 0;
  let solution = null;

  function snapshot() {
    const out = [];
    for (let r = 0; r < size; r += 1) {
      const row = [];
      for (let c = 0; c < size; c += 1) row.push(grid[r * size + c]);
      out.push(row);
    }
    return out;
  }

  function partnerMask(op, target, value) {
    let mask = 0;
    if (op === '+') {
      const other = target - value;
      if (other >= 1 && other <= size) mask |= 1 << (other - 1);
    } else if (op === '-') {
      const hi = value + target;
      const lo = value - target;
      if (hi >= 1 && hi <= size) mask |= 1 << (hi - 1);
      if (lo >= 1 && lo <= size) mask |= 1 << (lo - 1);
    } else if (op === '×') {
      if (value > 0 && target % value === 0) {
        const other = target / value;
        if (other >= 1 && other <= size) mask |= 1 << (other - 1);
      }
    } else if (op === '÷') {
      const hi = value * target;
      if (hi >= 1 && hi <= size) mask |= 1 << (hi - 1);
      if (value % target === 0) {
        const lo = value / target;
        if (lo >= 1 && lo <= size) mask |= 1 << (lo - 1);
      }
    }
    return mask;
  }

  // For two-cell cages, precompute the partner cell and op-derived domain
  // restriction so MRV can tighten a cell once its partner is placed.
  const partner = new Int16Array(total).fill(-1);
  const partnerOp = new Array(total).fill(null);
  const partnerTarget = new Int32Array(total);
  for (let i = 0; i < cageCells.length; i += 1) {
    if (cageCells[i].length === 2 && cageOps[i] !== null) {
      const [a, b] = cageCells[i];
      partner[a] = b;
      partner[b] = a;
      partnerOp[a] = cageOps[i];
      partnerOp[b] = cageOps[i];
      partnerTarget[a] = cageTargets[i];
      partnerTarget[b] = cageTargets[i];
    }
  }

  function search() {
    let best = -1;
    let bestMask = 0;
    let bestCount = size + 1;
    for (let flat = 0; flat < total; flat += 1) {
      if (grid[flat] !== 0) continue;
      const r = (flat / size) | 0;
      const c = flat % size;
      let avail = fullMask & ~(rowMask[r] | colMask[c]);
      if (avail === 0) return;
      const partnerCell = partner[flat];
      if (partnerCell !== -1) {
        const partnerValue = grid[partnerCell];
        if (partnerValue !== 0) {
          avail &= partnerMask(partnerOp[flat], partnerTarget[flat], partnerValue);
          if (avail === 0) return;
        }
      }
      const countCandidates = POP[avail];
      if (countCandidates < bestCount) {
        bestCount = countCandidates;
        best = flat;
        bestMask = avail;
        if (countCandidates === 1) break;
      }
    }
    if (best === -1) {
      count += 1;
      if (capture && solution === null) solution = snapshot();
      return;
    }
    const r = (best / size) | 0;
    const c = best % size;
    const cageIndex = cageOfCell[best];
    let mask = bestMask;
    while (mask && count < limit) {
      const bit = mask & -mask;
      mask ^= bit;
      const value = BIT_VALUE[bit];
      grid[best] = value;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      if (cageFeasible(cageIndex)) search();
      grid[best] = 0;
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
    }
  }

  search();
  return { count, solution };
}

/* ------------------------------ Generation ------------------------------- */

function gridsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let r = 0; r < a.length; r += 1) {
    if (!Array.isArray(a[r]) || !Array.isArray(b[r]) || a[r].length !== b[r].length) {
      return false;
    }
    for (let c = 0; c < a[r].length; c += 1) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}

function splitCage(cage, solution, difficulty, rand, size) {
  const cells = cage.cells;
  const n = cells.length;
  if (n <= 1) return [cage];
  if (n === 2) {
    return [
      makeCage([cells[0]], solution, difficulty, rand),
      makeCage([cells[1]], solution, difficulty, rand)
    ];
  }
  // Grow a random connected subset of about half the cage, then rebuild cages
  // from that subset plus the connected components of the remainder.
  const target = Math.ceil(n / 2);
  const members = new Set(cells.map((cell) => cellKey(cell.r, cell.c, size)));
  const start = cells[Math.floor(rand() * n)];
  const subset = [start];
  const inSubset = new Set([cellKey(start.r, start.c, size)]);
  while (subset.length < target) {
    const frontier = [];
    const seen = new Set();
    for (const member of subset) {
      for (const [dr, dc] of DIRS) {
        const nr = member.r + dr;
        const nc = member.c + dc;
        const key = cellKey(nr, nc, size);
        if (!members.has(key) || inSubset.has(key) || seen.has(key)) continue;
        seen.add(key);
        frontier.push({ r: nr, c: nc });
      }
    }
    if (frontier.length === 0) break;
    const next = frontier[Math.floor(rand() * frontier.length)];
    inSubset.add(cellKey(next.r, next.c, size));
    subset.push(next);
  }
  const rest = cells.filter((cell) => !inSubset.has(cellKey(cell.r, cell.c, size)));
  const components = rest.length > 0 ? connectedComponents(rest, size) : [];
  const pieces = [subset, ...components];
  return pieces.map((piece) => makeCage(piece, solution, difficulty, rand));
}

function countSingles(cages) {
  let singles = 0;
  for (const cage of cages) {
    if (cage.cells.length === 1) singles += 1;
  }
  return singles;
}

function generatePuzzle(difficulty, seed, round) {
  const spec = DIFFICULTY_SPECS[difficulty];
  const size = spec.size;
  const rand = mulberry32(mixSeed(seed, round, difficulty));
  const solution = buildLatinSquare(size, rand);
  const qualitySingles = difficulty === 'easy' ? 2 : difficulty === 'regular' ? 1 : 1;
  let fallbackCandidate = null;
  let bestSingles = Infinity;

  const accept = (cages) => finalizeCages(size, cages, solution);

  for (let attempt = 0; attempt < spec.attempts; attempt += 1) {
    let cages = buildCagePartition(size, spec, rand).map((cells) =>
      makeCage(cells, solution, difficulty, rand)
    );
    for (let refine = 0; refine <= spec.refinements; refine += 1) {
      const check = countSolutions(size, cages, 2, true);
      if (check.count === 1 && gridsEqual(check.solution, solution)) {
        const singles = countSingles(cages);
        if (singles <= qualitySingles) return accept(cages);
        if (singles < bestSingles) {
          bestSingles = singles;
          fallbackCandidate = cages;
        }
        break;
      }
      if (refine === spec.refinements) break;
      // Prefer splitting one of the largest cages (balanced split adds the
      // most constraint per split, keeping spans small).
      let bestSize = 0;
      for (const cage of cages) {
        if (cage.cells.length > bestSize) bestSize = cage.cells.length;
      }
      if (bestSize <= 1) break;
      const pool = [];
      for (let i = 0; i < cages.length; i += 1) {
        if (cages[i].cells.length >= Math.max(2, bestSize - 1)) pool.push(i);
      }
      const chosen = pool[Math.floor(rand() * pool.length)];
      const replacements = splitCage(cages[chosen], solution, difficulty, rand, size);
      const next = [];
      for (let i = 0; i < cages.length; i += 1) {
        if (i === chosen) next.push(...replacements);
        else next.push(cages[i]);
      }
      cages = next;
    }
  }

  if (fallbackCandidate) return accept(fallbackCandidate);

  // Guaranteed fallback: peel the final candidate until it is unique (all
  // single-cell cages is always unique).
  let cages = buildCagePartition(size, spec, rand).map((cells) =>
    makeCage(cells, solution, difficulty, rand)
  );
  let guard = 0;
  while (guard < size * size * 2) {
    guard += 1;
    const check = countSolutions(size, cages, 2, true);
    if (check.count === 1 && gridsEqual(check.solution, solution)) {
      return accept(cages);
    }
    let chosen = -1;
    let chosenSize = 0;
    for (let i = 0; i < cages.length; i += 1) {
      if (cages[i].cells.length > chosenSize) {
        chosenSize = cages[i].cells.length;
        chosen = i;
      }
    }
    if (chosen === -1 || chosenSize <= 1) break;
    const pieces = splitCage(cages[chosen], solution, difficulty, rand, size);
    const next = [];
    for (let i = 0; i < cages.length; i += 1) {
      if (i === chosen) next.push(...pieces);
      else next.push(cages[i]);
    }
    cages = next;
  }

  // Last resort: every cell as a single-cell cage (uniquely determines grid).
  cages = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      cages.push({ cells: [{ r, c }], op: null, target: solution[r][c] });
    }
  }
  return accept(cages);
}

function finalizeCages(size, cages, solution) {
  const normalized = cages.map((cage) => {
    const cells = sortCells(cage.cells);
    const values = cells.map((cell) => solution[cell.r][cell.c]);
    let op = cage.op;
    let target = cage.target;
    if (cells.length === 1) {
      op = null;
      target = values[0];
    } else if (op === null || !OPS.includes(op)) {
      // Defensive recompute (should not happen; makeCage always sets op).
      op = '+';
      target = values.reduce((total, value) => total + value, 0);
    } else if (op === '+') {
      target = values.reduce((total, value) => total + value, 0);
    } else if (op === '×') {
      target = values.reduce((total, value) => total * value, 1);
    } else if (op === '-') {
      target = Math.abs(values[0] - values[1]);
    } else if (op === '÷') {
      const hi = Math.max(values[0], values[1]);
      const lo = Math.min(values[0], values[1]);
      target = lo !== 0 && hi % lo === 0 ? hi / lo : 1;
    }
    return { cells, op, target };
  });
  normalized.sort((a, b) => {
    const ka = a.cells[0].r * size + a.cells[0].c;
    const kb = b.cells[0].r * size + b.cells[0].c;
    return ka - kb;
  });
  return { size, cages: normalized, solution };
}

/* ------------------------------- Helpers --------------------------------- */

export function cageLabel(cage) {
  if (!cage || typeof cage !== 'object') return '';
  const target = isInt(cage.target) ? String(cage.target) : '';
  if (cage.op === null || cage.op === undefined) return target;
  const op = OP_DISPLAY[cage.op] || String(cage.op);
  return `${target}${op}`;
}

export function cageIndexGrid(cages, size) {
  if (!isInt(size) || size < 1) return [];
  const grid = Array.from({ length: size }, () => new Array(size).fill(-1));
  if (!Array.isArray(cages)) return grid;
  for (let index = 0; index < cages.length; index += 1) {
    const cage = cages[index];
    if (!cage || !Array.isArray(cage.cells)) continue;
    for (const cell of cage.cells) {
      if (!cell || !isInt(cell.r) || !isInt(cell.c)) continue;
      if (inBounds(size, cell.r, cell.c)) grid[cell.r][cell.c] = index;
    }
  }
  return grid;
}

// Returns 'incomplete' | 'valid' | 'invalid' for a cage against a board.
export function cageStatus(cage, board) {
  if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells) || cage.cells.length === 0) {
    return 'invalid';
  }
  const values = [];
  for (const cell of cage.cells) {
    if (!cell || !Array.isArray(board) || !Array.isArray(board[cell.r])) return 'invalid';
    const value = board[cell.r][cell.c];
    if (!isInt(value) || value <= 0) return 'incomplete';
    values.push(value);
  }
  const target = cage.target;
  switch (cage.op) {
    case null:
    case undefined:
      return values.length === 1 && values[0] === target ? 'valid' : 'invalid';
    case '+': {
      const sum = values.reduce((total, value) => total + value, 0);
      return sum === target ? 'valid' : 'invalid';
    }
    case '×': {
      const product = values.reduce((total, value) => total * value, 1);
      return product === target ? 'valid' : 'invalid';
    }
    case '-': {
      if (values.length !== 2) return 'invalid';
      return Math.abs(values[0] - values[1]) === target ? 'valid' : 'invalid';
    }
    case '÷': {
      if (values.length !== 2) return 'invalid';
      const hi = Math.max(values[0], values[1]);
      const lo = Math.min(values[0], values[1]);
      if (lo === 0 || hi % lo !== 0) return 'invalid';
      return hi / lo === target ? 'valid' : 'invalid';
    }
    default:
      return 'invalid';
  }
}

function isGridShape(grid, size, allowZero) {
  if (!Array.isArray(grid) || grid.length !== size) return false;
  for (let r = 0; r < size; r += 1) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length !== size) return false;
    for (let c = 0; c < size; c += 1) {
      const value = row[c];
      if (!isInt(value)) return false;
      if (allowZero ? value < 0 || value > size : value < 1 || value > size) return false;
    }
  }
  return true;
}

export function isCompleteValidSolution(grid, size, cages) {
  if (!isGridShape(grid, size, false)) return false;
  for (let unit = 0; unit < size; unit += 1) {
    let rowMask = 0;
    let colMask = 0;
    for (let k = 0; k < size; k += 1) {
      rowMask |= 1 << (grid[unit][k] - 1);
      colMask |= 1 << (grid[k][unit] - 1);
    }
    const full = (1 << size) - 1;
    if (rowMask !== full || colMask !== full) return false;
  }
  if (Array.isArray(cages)) {
    for (const cage of cages) {
      if (cageStatus(cage, grid) !== 'valid') return false;
    }
  }
  return true;
}

function cloneCages(cages) {
  return cages.map((cage) => ({
    ...cage,
    cells: cage.cells.map((cell) => ({ r: cell.r, c: cell.c }))
  }));
}

function cloneState(state) {
  return {
    ...state,
    cages: cloneCages(state.cages),
    solution: state.solution.map((row) => row.slice()),
    board: state.board.map((row) => row.slice()),
    lastMove: state.lastMove && typeof state.lastMove === 'object' ? { ...state.lastMove } : state.lastMove
  };
}

function hasLegalMoves(board, size) {
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (board[r][c] !== 0) return true;
      for (let value = 1; value <= size; value += 1) {
        let used = false;
        for (let k = 0; k < size; k += 1) {
          if (board[r][k] === value || board[k][c] === value) {
            used = true;
            break;
          }
        }
        if (!used) return true;
      }
    }
  }
  return false;
}

/* -------------------------------- Engine --------------------------------- */

export const kenken = {
  id: GAME_ID,
  name: 'KenKen',
  difficulties: DIFFICULTIES,
  difficultySizes: DIFFICULTY_SIZES,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const difficulty = options.difficulty === undefined ? 'regular' : options.difficulty;
    if (!DIFFICULTIES.includes(difficulty)) {
      throw new Error(
        `Invalid difficulty: ${String(difficulty)} (expected easy, regular, or pro)`
      );
    }
    const seed = normalizeSeed(options.seed);
    const generated = generatePuzzle(difficulty, seed, round);
    const board = Array.from({ length: generated.size }, () => new Array(generated.size).fill(0));
    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      winnerLabel: null,
      round,
      moveCount: 0,
      seed,
      difficulty,
      size: generated.size,
      cages: generated.cages,
      solution: generated.solution,
      board,
      lastMove: null,
      selected: null
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (state.status !== undefined && state.status !== 'playing') return [];
    if (state.turn !== undefined && state.turn !== 0) return [];
    const size = state.size;
    if (!isInt(size) || size < 2 || size > 8) return [];
    const board = state.board;
    if (!isGridShape(board, size, true)) return [];
    const moves = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (board[r][c] !== 0) {
          moves.push({ type: 'clear', r, c });
          continue;
        }
        let used = 0;
        for (let k = 0; k < size; k += 1) {
          if (board[r][k] !== 0) used |= 1 << (board[r][k] - 1);
          if (board[k][c] !== 0) used |= 1 << (board[k][c] - 1);
        }
        for (let value = 1; value <= size; value += 1) {
          if ((used & (1 << (value - 1))) === 0) {
            moves.push({ type: 'set', r, c, value });
          }
        }
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object' || state.game !== GAME_ID) {
      throw new Error('Invalid kenken state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (state.status !== 'playing') {
      throw new Error(`Invalid game status: ${String(state.status)}`);
    }
    if (seatIndex !== 0) {
      throw new Error(`Invalid seat index: ${String(seatIndex)} (KenKen is a one-player game)`);
    }
    if (state.turn !== 0) {
      throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
    }
    const size = state.size;
    if (!isInt(size) || size < 2 || size > 8) {
      throw new Error('Invalid kenken state: missing or invalid size');
    }
    if (!isGridShape(state.board, size, true)) {
      throw new Error('Invalid kenken state: missing or invalid board');
    }
    if (!isGridShape(state.solution, size, false)) {
      throw new Error('Invalid kenken state: missing or invalid solution');
    }
    if (!Array.isArray(state.cages) || state.cages.length === 0) {
      throw new Error('Invalid kenken state: missing cages');
    }
    for (const cage of state.cages) {
      if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells) || cage.cells.length === 0) {
        throw new Error('Invalid kenken state: missing cages');
      }
      for (const cell of cage.cells) {
        if (!cell || !isInt(cell.r) || !isInt(cell.c) || !inBounds(size, cell.r, cell.c)) {
          throw new Error('Invalid kenken state: missing cages');
        }
      }
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { type, r, c } or { type:"set", r, c, value }');
    }
    if (move.type !== 'set' && move.type !== 'clear') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const { r, c } = move;
    if (!isInt(r) || r < 0 || r >= size || !isInt(c) || c < 0 || c >= size) {
      throw new Error(
        `Invalid cell: r=${String(r)}, c=${String(c)} (expected integers 0..${size - 1})`
      );
    }

    const next = cloneState(state);

    let normalizedMove;
    if (move.type === 'clear') {
      if (next.board[r][c] === 0) {
        throw new Error('Cell is already empty');
      }
      next.board[r][c] = 0;
      normalizedMove = { type: 'clear', r, c };
    } else {
      const value = move.value;
      if (!isInt(value) || value < 1 || value > size) {
        throw new Error(`Invalid value: ${String(value)} (expected integer 1..${size})`);
      }
      if (next.board[r][c] !== 0) {
        throw new Error('Cell is already filled');
      }
      for (let k = 0; k < size; k += 1) {
        if (next.board[r][k] === value) {
          throw new Error(`Conflict: value ${value} already appears in row ${r + 1}`);
        }
        if (next.board[k][c] === value) {
          throw new Error(`Conflict: value ${value} already appears in column ${c + 1}`);
        }
      }
      next.board[r][c] = value;
      normalizedMove = { type: 'set', r, c, value };
    }

    next.moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    next.lastMove = normalizedMove;
    next.selected = null;

    if (gridsEqual(next.board, next.solution)) {
      next.status = 'finished';
      next.winner = 0;
      next.result = 'solved';
      next.winnerLabel = 'Puzzle solved';
    } else if (!hasLegalMoves(next.board, size)) {
      next.status = 'finished';
      next.winner = 1;
      next.result = 'stuck';
      next.winnerLabel = 'Stuck';
    }
    return next;
  }
};

export default kenken;
