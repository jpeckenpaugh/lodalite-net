// Shared Chinese Checkers scenario metadata used by the engine, renderer,
// lobby setup, table view, AI and Worker option sanitizer. Pure and dependency-free.

export const TRIANGLE_COUNT = 6;
export const MAX_SEATS = 6;
export const TRIANGLE_NAMES = Object.freeze([
  'Bottom',
  'Lower Left',
  'Upper Left',
  'Top',
  'Upper Right',
  'Lower Right'
]);
export const SEAT_NAMES = Object.freeze(['Teal', 'Gold', 'Rose', 'Violet', 'Sky', 'Lime']);
export const SEAT_IDS = Object.freeze(['teal', 'gold', 'rose', 'violet', 'sky', 'lime']);
export const SEAT_COLORS = Object.freeze([
  { base: '#35c4b1', light: '#8ef4e4', dark: '#0c5557', rgb: '94,234,212' },
  { base: '#f6c453', light: '#ffdd8f', dark: '#9a5f12', rgb: '246,196,83' },
  { base: '#fb7185', light: '#ffb3c0', dark: '#7c1d32', rgb: '251,113,133' },
  { base: '#a78bfa', light: '#d8ccff', dark: '#3f2a7a', rgb: '167,139,250' },
  { base: '#38bdf8', light: '#bae6fd', dark: '#0c4a6e', rgb: '56,189,248' },
  { base: '#a3e635', light: '#d9f99d', dark: '#3f6212', rgb: '163,230,53' }
]);

// Scenario starting triangles use clockwise triangle ids:
// 0 Bottom, 1 Lower Left, 2 Upper Left, 3 Top, 4 Upper Right, 5 Lower Right.
// Each seat targets the opposite triangle ((triangle + 3) % 6).
export const SCENARIOS = Object.freeze({
  classic: Object.freeze({
    id: 'classic',
    label: '2P Classic',
    shortLabel: 'Classic · 2P',
    description: 'Two players race across the star with 10 pegs each.',
    seatCount: 2,
    triangles: Object.freeze([0, 3]),
    teams: null,
    defaultPegs: 10,
    allowedPegs: Object.freeze([10])
  }),
  ffa3: Object.freeze({
    id: 'ffa3',
    label: '3P Free-for-All',
    shortLabel: '3P Free-for-All',
    description: 'Three alternating points; first to fill the opposite triangle wins.',
    seatCount: 3,
    triangles: Object.freeze([0, 2, 4]),
    teams: null,
    defaultPegs: 10,
    allowedPegs: Object.freeze([10])
  }),
  ffa4: Object.freeze({
    id: 'ffa4',
    label: '4P Free-for-All',
    shortLabel: '4P Free-for-All',
    description: 'Four seats in two opposite pairs; first to finish wins.',
    seatCount: 4,
    triangles: Object.freeze([0, 1, 3, 4]),
    teams: null,
    defaultPegs: 10,
    allowedPegs: Object.freeze([6, 10])
  }),
  teams4side: Object.freeze({
    id: 'teams4side',
    label: '4P 2v2 Side Swap',
    shortLabel: '4P 2v2 · Side Swap',
    description: 'Adjacent teammates swap sides; first team with every peg home wins.',
    seatCount: 4,
    triangles: Object.freeze([0, 3, 1, 4]),
    teams: Object.freeze([0, 1, 0, 1]),
    defaultPegs: 10,
    allowedPegs: Object.freeze([6, 10])
  }),
  teams4opposite: Object.freeze({
    id: 'teams4opposite',
    label: '4P 2v2 Opposite Partners',
    shortLabel: '4P 2v2 · Opposite Partners',
    description: 'Opposite teammates swap triangles; first pair to swap all pegs wins.',
    seatCount: 4,
    triangles: Object.freeze([0, 1, 3, 4]),
    teams: Object.freeze([0, 1, 0, 1]),
    defaultPegs: 10,
    allowedPegs: Object.freeze([6, 10])
  }),
  ffa6: Object.freeze({
    id: 'ffa6',
    label: '6P Free-for-All',
    shortLabel: '6P Free-for-All',
    description: 'All six points in play; each player races to the opposite triangle.',
    seatCount: 6,
    triangles: Object.freeze([0, 1, 2, 3, 4, 5]),
    teams: null,
    defaultPegs: 6,
    allowedPegs: Object.freeze([6, 10])
  }),
  pairs6: Object.freeze({
    id: 'pairs6',
    label: '6P 2v2v2 Pairs',
    shortLabel: '6P 2v2v2 Pairs',
    description: 'Three opposite pairs race to swap triangles; first pair home wins.',
    seatCount: 6,
    triangles: Object.freeze([0, 1, 2, 3, 4, 5]),
    teams: Object.freeze([0, 1, 2, 0, 1, 2]),
    defaultPegs: 6,
    allowedPegs: Object.freeze([6, 10])
  }),
  teams6: Object.freeze({
    id: 'teams6',
    label: '6P 3v3 Teams',
    shortLabel: '6P 3v3 Teams',
    description: 'Alternating teams of three; first team with every peg home wins.',
    seatCount: 6,
    triangles: Object.freeze([0, 1, 2, 3, 4, 5]),
    teams: Object.freeze([0, 1, 0, 1, 0, 1]),
    defaultPegs: 6,
    allowedPegs: Object.freeze([6, 10])
  })
});

export const SCENARIO_LIST = Object.freeze(Object.values(SCENARIOS));
export const DEFAULT_SCENARIO = 'classic';

export function isScenarioId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(SCENARIOS, id);
}

export function normalizeChineseCheckersOptions(raw) {
  const opts = raw && typeof raw === 'object' ? raw : {};
  const scenario = isScenarioId(opts.scenario) ? opts.scenario : DEFAULT_SCENARIO;
  const def = SCENARIOS[scenario];
  const requested = Number(opts.pegs);
  const pegs =
    def.allowedPegs.includes(requested) ? requested : def.defaultPegs;
  return { scenario, pegs };
}

export function getChineseCheckersConfig(raw) {
  // Accept either a state-like object ({ options }) or an options object.
  const opts =
    raw && typeof raw === 'object' && raw.options && typeof raw.options === 'object'
      ? raw.options
      : raw;
  const normalized = normalizeChineseCheckersOptions(opts);
  const def = SCENARIOS[normalized.scenario];
  const seatCount = def.seatCount;
  const teams = def.teams ? def.teams.slice() : null;
  const startingTriangles = def.triangles.slice();
  const targetTriangles = startingTriangles.map((t) => (t + 3) % 6);
  return {
    scenario: normalized.scenario,
    label: def.label,
    description: def.description,
    pegs: normalized.pegs,
    defaultPegs: def.defaultPegs,
    allowedPegs: def.allowedPegs.slice(),
    seatCount,
    teams,
    startingTriangles,
    targetTriangles,
    teamCount: teams ? Math.max(...teams) + 1 : 0
  };
}

export function teamMembers(cfg, teamId) {
  if (!cfg || !cfg.teams || teamId === null || teamId === undefined) return [];
  const members = [];
  for (let i = 0; i < cfg.teams.length; i += 1) {
    if (cfg.teams[i] === teamId) members.push(i);
  }
  return members;
}
