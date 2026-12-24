// Single game registry for Lodalite tiles, filters, lobbies, rules, and INDEX.
// Metadata is intentionally dependency-free and shared with the browser client.
import { GAMES, GAME_IDS } from './protocol.js';
import { getOpponents } from './opponents.js';
import { hasGuide } from './guides/index.js';

export const GAME_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'board', label: 'Board' },
  { id: 'cards', label: 'Cards' },
  { id: 'puzzles', label: 'Puzzles' },
  { id: 'dice', label: 'Dice' },
  { id: 'words', label: 'Words' }
]);

export const CATALOG_FAMILIES = Object.freeze(['board', 'cards', 'puzzles', 'dice', 'words']);

const META = {
  'tic-tac-toe': { family: 'board', accent: '#ffb454', aliases: ['tic tac toe', 'noughts and crosses', 'x and o'] },
  checkers: { family: 'board', accent: '#35d6c4', aliases: ['draughts', 'english draughts'] },
  chess: { family: 'board', accent: '#8ea2ff', aliases: ['western chess'] },
  'gem-miner': { family: 'puzzles', accent: '#5eead4', aliases: ['minesweeper', 'mine sweeper'] },
  xiangqi: { family: 'board', accent: '#ff8a5b', aliases: ['chinese chess', 'xiang qi'] },
  siziqi: { family: 'board', accent: '#f87171', aliases: ['connect four', 'connect 4', 'four in a row', 'drop four'] },
  solitaire: { family: 'cards', accent: '#35d6c4', aliases: ['klondike', 'patience'] },
  euchre: { family: 'cards', accent: '#f6c453', aliases: ['euchre card game'] },
  hearts: { family: 'cards', accent: '#fb7185', aliases: ['hearts card game'] },
  'gin-rummy': { family: 'cards', accent: '#a78bfa', aliases: ['gin', 'rummy'] },
  'crazy-eights': { family: 'cards', accent: '#f472b6', aliases: ['crazy 8s', 'crazy 8', 'crazy eights'] },
  backgammon: { family: 'dice', accent: '#d9a45f', aliases: ['backgammon board'] },
  reversi: { family: 'board', accent: '#60a5fa', aliases: ['othello'] },
  'nine-mens-morris': { family: 'board', accent: '#c084fc', aliases: ['morris', 'mill game', 'nine men’s morris', 'nine mens morris'] },
  'dots-and-boxes': { family: 'board', accent: '#38bdf8', aliases: ['dots boxes', 'boxes'] },
  battleship: { family: 'board', accent: '#7dd3fc', aliases: ['battleships', 'sea battle', 'naval battle'] },
  'liars-dice': { family: 'dice', accent: '#f59e0b', aliases: ['liar dice', 'perudo', 'bluff dice'] },
  'word-hunt': { family: 'words', accent: '#34d399', aliases: ['boggle', 'word search', 'word grid'] },
  spades: { family: 'cards', accent: '#94a3b8', aliases: ['spades card game'] },
  cribbage: { family: 'cards', accent: '#f6c453', aliases: ['crib'] },
  dominoes: { family: 'dice', accent: '#fbbf24', aliases: ['domino', 'dominoes tiles'] },
  yacht: { family: 'dice', accent: '#38bdf8', aliases: ['yahtzee', 'dice poker'] },
  gomoku: { family: 'board', accent: '#f6c453', aliases: ['five in a row', 'connect five', 'go-moku', 'gobang'] },
  quarto: { family: 'board', accent: '#a78bfa', aliases: ['quarto board game'] },
  mancala: { family: 'board', accent: '#f59e0b', aliases: ['kalah', 'sowing game'] },
  'chinese-checkers': { family: 'board', accent: '#f472b6', aliases: ['chinese checkers', 'star checkers'] },
  mastermind: { family: 'puzzles', accent: '#fb7185', aliases: ['codebreaker', 'code breaker', 'bulls and cows'] },
  'mahjong-solitaire': { family: 'puzzles', accent: '#34d399', aliases: ['mahjong', 'mahjongg', 'tile match'] },
  go: { family: 'board', accent: '#e2e8f0', aliases: ['weiqi', 'baduk', 'go board game'] },
  ludo: { family: 'board', accent: '#4ade80', aliases: ['ludo board', 'parcheesi', 'trouble'] },
  pentago: { family: 'board', accent: '#c084fc', aliases: ['pentago board game'] },
  quoridor: { family: 'board', accent: '#f59e0b', aliases: ['wall game', 'quoridor board game'] },
  set: { family: 'board', accent: '#a78bfa', aliases: ['set card game', 'set game'] },
  'peg-solitaire': { family: 'puzzles', accent: '#f6c453', aliases: ['peg board', 'peg jump'] },
  sudoku: { family: 'puzzles', accent: '#60a5fa', aliases: ['number puzzle', 'sudoku puzzle'] },
  hive: { family: 'board', accent: '#fbbf24', aliases: ['hive board game', 'bug game'] },
  'word-duel': { family: 'words', accent: '#34d399', aliases: ['scrabble', 'crossword duel', 'word scrabble'] },
  coup: { family: 'cards', accent: '#fb7185', aliases: ['coup card game', 'bluff card game'] },
  hex: { family: 'board', accent: '#60a5fa', aliases: ['hex board game', 'connection game'] },
  onitama: { family: 'board', accent: '#f97316', aliases: ['onitama board game', 'martial chess'] },
  abalone: { family: 'board', accent: '#38bdf8', aliases: ['abalone board game', 'marble push'] },
  blokus: { family: 'board', accent: '#a78bfa', aliases: ['blokus board game', 'polyomino game'] },
  tsuro: { family: 'board', accent: '#34d399', aliases: ['tsuro board game', 'path game'] },
  'love-letter': { family: 'cards', accent: '#fb7185', aliases: ['love letter', 'love letter card game'] },
  skull: { family: 'cards', accent: '#f59e0b', aliases: ['skull and roses', 'skull card game', 'bluffing game'] },
  farkle: { family: 'dice', accent: '#f6c453', aliases: ['six dice', 'ten thousand', '10000', 'dice push'] },
  freecell: { family: 'cards', accent: '#35d6c4', aliases: ['free cell', 'freecell solitaire'] },
  2048: { family: 'puzzles', accent: '#ffb454', aliases: ['2048 game', 'merge tiles', 'threes'] },
  kenken: { family: 'puzzles', accent: '#8ea2ff', aliases: ['calcudoku', 'math sudoku', 'kenken puzzle'] },
  'spelling-bee': { family: 'words', accent: '#f6c453', aliases: ['spelling bee', 'pangram', 'word puzzle'] }
};

function normalizeAlias(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function buildEntry(id) {
  const game = GAMES[id];
  const meta = META[id] || { family: 'board', accent: '#5eead4', aliases: [] };
  const opponents = getOpponents(id);
  const singlePlayer = game.singlePlayer === true;
  const ai = opponents.length > 0;
  const solo = singlePlayer ? !ai : game.solo === true;
  const online = game.seats > 1 && !singlePlayer;
  const localAi = ai;
  const seats = game.seats;
  const humanSeats = online ? seats : 1;
  const joinableSeats = online ? seats : 0;
  const aiSeats = ai ? Math.max(0, seats - 1) : 0;
  const aliases = [...new Set([id, game.name, ...(meta.aliases || [])].map(normalizeAlias).filter(Boolean))];
  const artwork = Object.freeze({ source: 'gameArt', gameId: id });
  const rules = Object.freeze({ available: hasGuide(id), guide: 'shared/guides', gameId: id });

  return Object.freeze({
    id,
    name: game.name,
    title: game.name,
    tagline: game.tagline || '',
    aliases: Object.freeze(aliases),
    family: meta.family,
    accent: meta.accent || '#5eead4',
    artwork,
    artworkSource: 'gameArt',
    rules,
    rulesLink: `shared/guides/index.js#${id}`,
    seats,
    humanSeats,
    joinableSeats,
    aiSeats,
    singlePlayer,
    localAi,
    modes: Object.freeze({
      solo,
      ai,
      online,
      watch: true
    })
  });
}

export const GAME_CATALOG = Object.freeze(
  Object.fromEntries(GAME_IDS.map((id) => [id, buildEntry(id)]))
);

export const GAME_CATALOG_LIST = Object.freeze(GAME_IDS.map((id) => GAME_CATALOG[id]));

export function getCatalogEntry(id) {
  return GAME_CATALOG[id] || null;
}

export function catalogFamilyLabel(family) {
  return GAME_FILTERS.find((f) => f.id === family)?.label || family;
}

export function findCatalogGames(query) {
  const q = normalizeAlias(query);
  if (!q) return GAME_CATALOG_LIST;
  return GAME_CATALOG_LIST.filter(
    (entry) =>
      entry.name.toLowerCase().includes(q) ||
      entry.title.toLowerCase().includes(q) ||
      entry.id.includes(q) ||
      entry.family.includes(q) ||
      entry.aliases.some((alias) => alias.includes(q))
  );
}

export function filterCatalogGames({ query = '', filter = 'all', favorites = [] } = {}) {
  let list = findCatalogGames(query);
  if (filter === 'favorites') {
    const fav = new Set(Array.isArray(favorites) ? favorites : []);
    list = list.filter((entry) => fav.has(entry.id));
  } else if (filter && filter !== 'all') {
    list = list.filter((entry) => entry.family === filter);
  }
  return list;
}

export function capabilityDetails(entry) {
  if (!entry || !entry.modes) return [];
  const name = entry.name || entry.title || entry.id || 'This game';
  const details = [];
  if (entry.modes.solo) {
    details.push({ id: 'solo', label: 'Solo', ariaLabel: `${name}: Solo play available` });
  }
  if (entry.modes.ai) {
    details.push({ id: 'ai', label: 'AI', ariaLabel: `${name}: Play against AI opponents` });
  }
  if (entry.modes.online) {
    details.push({ id: 'online', label: 'Online', ariaLabel: `${name}: Online multiplayer with joinable human seats` });
  }
  if (entry.modes.watch) {
    details.push({ id: 'watch', label: 'Watch', ariaLabel: `${name}: Watch or spectate tables` });
  }
  return details;
}

export function capabilityLabels(entry) {
  return capabilityDetails(entry).map((detail) => detail.label);
}
