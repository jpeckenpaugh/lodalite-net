// Stable recurring AI opponents shared by the client, the Worker, and tests.
// Three per game: easy, regular, pro. Quick Play uses the regular opponent.

export const AI_DIFFICULTIES = ['easy', 'regular', 'pro'];

export const AI_DIFFICULTY_LABELS = {
  easy: 'Easy',
  regular: 'Regular',
  pro: 'Pro'
};

export const AI_OPPONENTS = {
  'tic-tac-toe': [
    { id: 'tic-tac-toe-easy', game: 'tic-tac-toe', name: 'Pip', avatar: '🐣', difficulty: 'easy', accent: '#f6c453' },
    { id: 'tic-tac-toe-regular', game: 'tic-tac-toe', name: 'Tock', avatar: '🦉', difficulty: 'regular', accent: '#5eead4' },
    { id: 'tic-tac-toe-pro', game: 'tic-tac-toe', name: 'Gridlock', avatar: '🤖', difficulty: 'pro', accent: '#a78bfa' }
  ],
  checkers: [
    { id: 'checkers-easy', game: 'checkers', name: 'Frogger', avatar: '🐸', difficulty: 'easy', accent: '#f6c453' },
    { id: 'checkers-regular', game: 'checkers', name: 'Hopper', avatar: '🐇', difficulty: 'regular', accent: '#5eead4' },
    { id: 'checkers-pro', game: 'checkers', name: 'Monarch', avatar: '👑', difficulty: 'pro', accent: '#a78bfa' }
  ],
  chess: [
    { id: 'chess-easy', game: 'chess', name: 'Brambles', avatar: '🐢', difficulty: 'easy', accent: '#f6c453' },
    { id: 'chess-regular', game: 'chess', name: 'Knightly', avatar: '🐴', difficulty: 'regular', accent: '#5eead4' },
    { id: 'chess-pro', game: 'chess', name: 'Sovereign', avatar: '🧙', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'gem-miner': [
    { id: 'gem-miner-easy', game: 'gem-miner', name: 'Pebble', avatar: '🪨', difficulty: 'easy', accent: '#f6c453' },
    { id: 'gem-miner-regular', game: 'gem-miner', name: 'Sparky', avatar: '⛏️', difficulty: 'regular', accent: '#5eead4' },
    { id: 'gem-miner-pro', game: 'gem-miner', name: 'Geoda', avatar: '💎', difficulty: 'pro', accent: '#a78bfa' }
  ],
  xiangqi: [
    { id: 'xiangqi-easy', game: 'xiangqi', name: 'Bamboo', avatar: '🐼', difficulty: 'easy', accent: '#f6c453' },
    { id: 'xiangqi-regular', game: 'xiangqi', name: 'Dynasty', avatar: '🐉', difficulty: 'regular', accent: '#5eead4' },
    { id: 'xiangqi-pro', game: 'xiangqi', name: 'Lantern', avatar: '🏮', difficulty: 'pro', accent: '#a78bfa' }
  ],
  siziqi: [
    { id: 'siziqi-easy', game: 'siziqi', name: 'Pips', avatar: '🔴', difficulty: 'easy', accent: '#f6c453' },
    { id: 'siziqi-regular', game: 'siziqi', name: 'Stacker', avatar: '🟡', difficulty: 'regular', accent: '#5eead4' },
    { id: 'siziqi-pro', game: 'siziqi', name: 'Gravity', avatar: '🌀', difficulty: 'pro', accent: '#a78bfa' }
  ],
  solitaire: [],
  euchre: [
    { id: 'euchre-easy', game: 'euchre', name: 'Jester', avatar: '🃏', difficulty: 'easy', accent: '#f6c453' },
    { id: 'euchre-regular', game: 'euchre', name: 'Shuffles', avatar: '🎩', difficulty: 'regular', accent: '#5eead4' },
    { id: 'euchre-pro', game: 'euchre', name: 'Bower', avatar: '👑', difficulty: 'pro', accent: '#a78bfa' }
  ],
  hearts: [
    { id: 'hearts-easy', game: 'hearts', name: 'Cupid', avatar: '💘', difficulty: 'easy', accent: '#f6c453' },
    { id: 'hearts-regular', game: 'hearts', name: 'Queenie', avatar: '👑', difficulty: 'regular', accent: '#5eead4' },
    { id: 'hearts-pro', game: 'hearts', name: 'Wildcard', avatar: '🎴', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'gin-rummy': [
    { id: 'gin-rummy-easy', game: 'gin-rummy', name: 'Melody', avatar: '🎵', difficulty: 'easy', accent: '#f6c453' },
    { id: 'gin-rummy-regular', game: 'gin-rummy', name: 'Ginny', avatar: '🍋', difficulty: 'regular', accent: '#5eead4' },
    { id: 'gin-rummy-pro', game: 'gin-rummy', name: 'Knockout', avatar: '🥊', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'crazy-eights': [
    { id: 'crazy-eights-easy', game: 'crazy-eights', name: 'Loopy', avatar: '🌀', difficulty: 'easy', accent: '#f6c453' },
    { id: 'crazy-eights-regular', game: 'crazy-eights', name: 'Eightball', avatar: '🎱', difficulty: 'regular', accent: '#5eead4' },
    { id: 'crazy-eights-pro', game: 'crazy-eights', name: 'Rainbow', avatar: '🌈', difficulty: 'pro', accent: '#a78bfa' }
  ],
  backgammon: [
    { id: 'backgammon-easy', game: 'backgammon', name: 'Dottie', avatar: '🎲', difficulty: 'easy', accent: '#f6c453' },
    { id: 'backgammon-regular', game: 'backgammon', name: 'Blot', avatar: '🎯', difficulty: 'regular', accent: '#5eead4' },
    { id: 'backgammon-pro', game: 'backgammon', name: 'Prime', avatar: '🧱', difficulty: 'pro', accent: '#a78bfa' }
  ],
  reversi: [
    { id: 'reversi-easy', game: 'reversi', name: 'Flipper', avatar: '🐬', difficulty: 'easy', accent: '#f6c453' },
    { id: 'reversi-regular', game: 'reversi', name: 'Disc', avatar: '⚫', difficulty: 'regular', accent: '#5eead4' },
    { id: 'reversi-pro', game: 'reversi', name: 'Inverter', avatar: '🔄', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'nine-mens-morris': [
    { id: 'nine-mens-morris-easy', game: 'nine-mens-morris', name: 'Miller', avatar: '🌾', difficulty: 'easy', accent: '#f6c453' },
    { id: 'nine-mens-morris-regular', game: 'nine-mens-morris', name: 'Mason', avatar: '🔨', difficulty: 'regular', accent: '#5eead4' },
    { id: 'nine-mens-morris-pro', game: 'nine-mens-morris', name: 'Loom', avatar: '🧵', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'dots-and-boxes': [
    { id: 'dots-and-boxes-easy', game: 'dots-and-boxes', name: 'Dotty', avatar: '🔵', difficulty: 'easy', accent: '#f6c453' },
    { id: 'dots-and-boxes-regular', game: 'dots-and-boxes', name: 'Boxer', avatar: '📦', difficulty: 'regular', accent: '#5eead4' },
    { id: 'dots-and-boxes-pro', game: 'dots-and-boxes', name: 'Squarer', avatar: '⬜', difficulty: 'pro', accent: '#a78bfa' }
  ],
  battleship: [
    { id: 'battleship-easy', game: 'battleship', name: 'Skipper', avatar: '⚓', difficulty: 'easy', accent: '#f6c453' },
    { id: 'battleship-regular', game: 'battleship', name: 'Sonar', avatar: '📡', difficulty: 'regular', accent: '#5eead4' },
    { id: 'battleship-pro', game: 'battleship', name: 'Admiral', avatar: '🎖️', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'liars-dice': [
    { id: 'liars-dice-easy', game: 'liars-dice', name: 'Bluff', avatar: '🎭', difficulty: 'easy', accent: '#f6c453' },
    { id: 'liars-dice-regular', game: 'liars-dice', name: 'Shaker', avatar: '🧂', difficulty: 'regular', accent: '#5eead4' },
    { id: 'liars-dice-pro', game: 'liars-dice', name: 'Oracle', avatar: '🔮', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'word-hunt': [
    { id: 'word-hunt-easy', game: 'word-hunt', name: 'Scribble', avatar: '✏️', difficulty: 'easy', accent: '#f6c453' },
    { id: 'word-hunt-regular', game: 'word-hunt', name: 'Lexi', avatar: '📖', difficulty: 'regular', accent: '#5eead4' },
    { id: 'word-hunt-pro', game: 'word-hunt', name: 'Wordsmith', avatar: '🧠', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'spades': [
    { id: 'spades-easy', game: 'spades', name: 'Ace', avatar: '♠', difficulty: 'easy', accent: '#f6c453' },
    { id: 'spades-regular', game: 'spades', name: 'Bidder', avatar: '🃏', difficulty: 'regular', accent: '#5eead4' },
    { id: 'spades-pro', game: 'spades', name: 'Trump', avatar: '👑', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'cribbage': [
    { id: 'cribbage-easy', game: 'cribbage', name: 'Peggy', avatar: '📌', difficulty: 'easy', accent: '#f6c453' },
    { id: 'cribbage-regular', game: 'cribbage', name: 'Fifteen', avatar: '🔢', difficulty: 'regular', accent: '#5eead4' },
    { id: 'cribbage-pro', game: 'cribbage', name: 'Cribber', avatar: '🧺', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'dominoes': [
    { id: 'dominoes-easy', game: 'dominoes', name: 'Domino', avatar: '🁫', difficulty: 'easy', accent: '#f6c453' },
    { id: 'dominoes-regular', game: 'dominoes', name: 'Boneyard', avatar: '🦴', difficulty: 'regular', accent: '#5eead4' },
    { id: 'dominoes-pro', game: 'dominoes', name: 'DoubleSix', avatar: '🎲', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'yacht': [
    { id: 'yacht-easy', game: 'yacht', name: 'Skipper', avatar: '⚓', difficulty: 'easy', accent: '#f6c453' },
    { id: 'yacht-regular', game: 'yacht', name: 'Roller', avatar: '🎲', difficulty: 'regular', accent: '#5eead4' },
    { id: 'yacht-pro', game: 'yacht', name: 'Captain', avatar: '🧭', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'gomoku': [
    { id: 'gomoku-easy', game: 'gomoku', name: 'Pebble', avatar: '⚪', difficulty: 'easy', accent: '#f6c453' },
    { id: 'gomoku-regular', game: 'gomoku', name: 'Ridge', avatar: '⛰️', difficulty: 'regular', accent: '#5eead4' },
    { id: 'gomoku-pro', game: 'gomoku', name: 'Fivefold', avatar: '🌟', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'quarto': [
    { id: 'quarto-easy', game: 'quarto', name: 'Square', avatar: '🟦', difficulty: 'easy', accent: '#f6c453' },
    { id: 'quarto-regular', game: 'quarto', name: 'Rounder', avatar: '⚪', difficulty: 'regular', accent: '#5eead4' },
    { id: 'quarto-pro', game: 'quarto', name: 'Master', avatar: '🧩', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'mancala': [
    { id: 'mancala-easy', game: 'mancala', name: 'Sower', avatar: '🌱', difficulty: 'easy', accent: '#f6c453' },
    { id: 'mancala-regular', game: 'mancala', name: 'Pebble', avatar: '🪨', difficulty: 'regular', accent: '#5eead4' },
    { id: 'mancala-pro', game: 'mancala', name: 'Harvest', avatar: '🧺', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'chinese-checkers': [
    { id: 'chinese-checkers-easy', game: 'chinese-checkers', name: 'Hopper', avatar: '🐇', difficulty: 'easy', accent: '#f6c453' },
    { id: 'chinese-checkers-regular', game: 'chinese-checkers', name: 'Star', avatar: '⭐', difficulty: 'regular', accent: '#5eead4' },
    { id: 'chinese-checkers-pro', game: 'chinese-checkers', name: 'Compass', avatar: '🧭', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'mastermind': [],
  'mahjong-solitaire': [],
  'go': [
    { id: 'go-easy', game: 'go', name: 'Komoku', avatar: '⚫', difficulty: 'easy', accent: '#f6c453' },
    { id: 'go-regular', game: 'go', name: 'Tengen', avatar: '⚪', difficulty: 'regular', accent: '#5eead4' },
    { id: 'go-pro', game: 'go', name: 'Shusaku', avatar: '🀄', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'ludo': [
    { id: 'ludo-easy', game: 'ludo', name: 'Pip', avatar: '🎲', difficulty: 'easy', accent: '#f6c453' },
    { id: 'ludo-regular', game: 'ludo', name: 'Sprinter', avatar: '🏃', difficulty: 'regular', accent: '#5eead4' },
    { id: 'ludo-pro', game: 'ludo', name: 'Homeward', avatar: '🏠', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'pentago': [
    { id: 'pentago-easy', game: 'pentago', name: 'Twist', avatar: '🔄', difficulty: 'easy', accent: '#f6c453' },
    { id: 'pentago-regular', game: 'pentago', name: 'Quadrant', avatar: '🔳', difficulty: 'regular', accent: '#5eead4' },
    { id: 'pentago-pro', game: 'pentago', name: 'Orbit', avatar: '🪐', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'quoridor': [
    { id: 'quoridor-easy', game: 'quoridor', name: 'Waller', avatar: '🧱', difficulty: 'easy', accent: '#f6c453' },
    { id: 'quoridor-regular', game: 'quoridor', name: 'Pathfinder', avatar: '🧭', difficulty: 'regular', accent: '#5eead4' },
    { id: 'quoridor-pro', game: 'quoridor', name: 'Blocker', avatar: '🚧', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'set': [
    { id: 'set-easy', game: 'set', name: 'Matcher', avatar: '🔷', difficulty: 'easy', accent: '#f6c453' },
    { id: 'set-regular', game: 'set', name: 'Triplet', avatar: '🔺', difficulty: 'regular', accent: '#5eead4' },
    { id: 'set-pro', game: 'set', name: 'Pattern', avatar: '🧩', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'hive': [
    { id: 'hive-easy', game: 'hive', name: 'Queenbee', avatar: '🐝', difficulty: 'easy', accent: '#f6c453' },
    { id: 'hive-regular', game: 'hive', name: 'Spider', avatar: '🕷️', difficulty: 'regular', accent: '#5eead4' },
    { id: 'hive-pro', game: 'hive', name: 'Beetle', avatar: '🪲', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'word-duel': [
    { id: 'word-duel-easy', game: 'word-duel', name: 'Tilewise', avatar: '🔤', difficulty: 'easy', accent: '#f6c453' },
    { id: 'word-duel-regular', game: 'word-duel', name: 'Crossword', avatar: '📝', difficulty: 'regular', accent: '#5eead4' },
    { id: 'word-duel-pro', game: 'word-duel', name: 'Lexicon', avatar: '📚', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'coup': [
    { id: 'coup-easy', game: 'coup', name: 'Duke', avatar: '🎩', difficulty: 'easy', accent: '#f6c453' },
    { id: 'coup-regular', game: 'coup', name: 'Contessa', avatar: '🌹', difficulty: 'regular', accent: '#5eead4' },
    { id: 'coup-pro', game: 'coup', name: 'Assassin', avatar: '🗡️', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'peg-solitaire': [],
  'sudoku': [],
  'hex': [
    { id: 'hex-easy', game: 'hex', name: 'Rhombus', avatar: '🔷', difficulty: 'easy', accent: '#f6c453' },
    { id: 'hex-regular', game: 'hex', name: 'Bridge', avatar: '🌉', difficulty: 'regular', accent: '#5eead4' },
    { id: 'hex-pro', game: 'hex', name: 'Ladder', avatar: '🪜', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'onitama': [
    { id: 'onitama-easy', game: 'onitama', name: 'Sensei', avatar: '🥋', difficulty: 'easy', accent: '#f6c453' },
    { id: 'onitama-regular', game: 'onitama', name: 'Temple', avatar: '🏯', difficulty: 'regular', accent: '#5eead4' },
    { id: 'onitama-pro', game: 'onitama', name: 'Grandmaster', avatar: '🐉', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'abalone': [
    { id: 'abalone-easy', game: 'abalone', name: 'Shell', avatar: '🐚', difficulty: 'easy', accent: '#f6c453' },
    { id: 'abalone-regular', game: 'abalone', name: 'Bump', avatar: '💠', difficulty: 'regular', accent: '#5eead4' },
    { id: 'abalone-pro', game: 'abalone', name: 'Tide', avatar: '🌊', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'blokus': [
    { id: 'blokus-easy', game: 'blokus', name: 'Corner', avatar: '📐', difficulty: 'easy', accent: '#f6c453' },
    { id: 'blokus-regular', game: 'blokus', name: 'Poly', avatar: '🧩', difficulty: 'regular', accent: '#5eead4' },
    { id: 'blokus-pro', game: 'blokus', name: 'Tessellate', avatar: '🔳', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'tsuro': [
    { id: 'tsuro-easy', game: 'tsuro', name: 'Path', avatar: '🛤️', difficulty: 'easy', accent: '#f6c453' },
    { id: 'tsuro-regular', game: 'tsuro', name: 'Dragon', avatar: '🐲', difficulty: 'regular', accent: '#5eead4' },
    { id: 'tsuro-pro', game: 'tsuro', name: 'Compass', avatar: '🧭', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'love-letter': [
    { id: 'love-letter-easy', game: 'love-letter', name: 'Countess', avatar: '👑', difficulty: 'easy', accent: '#f6c453' },
    { id: 'love-letter-regular', game: 'love-letter', name: 'Guard', avatar: '🛡️', difficulty: 'regular', accent: '#5eead4' },
    { id: 'love-letter-pro', game: 'love-letter', name: 'Spy', avatar: '🕵️', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'skull': [
    { id: 'skull-easy', game: 'skull', name: 'Rose', avatar: '🌹', difficulty: 'easy', accent: '#f6c453' },
    { id: 'skull-regular', game: 'skull', name: 'Bluffer', avatar: '🎭', difficulty: 'regular', accent: '#5eead4' },
    { id: 'skull-pro', game: 'skull', name: 'Daredevil', avatar: '💀', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'farkle': [
    { id: 'farkle-easy', game: 'farkle', name: 'Lucky', avatar: '🍀', difficulty: 'easy', accent: '#f6c453' },
    { id: 'farkle-regular', game: 'farkle', name: 'Banker', avatar: '🏦', difficulty: 'regular', accent: '#5eead4' },
    { id: 'farkle-pro', game: 'farkle', name: 'HotDice', avatar: '🎲', difficulty: 'pro', accent: '#a78bfa' }
  ],
  'freecell': [],
  '2048': [],
  'kenken': [],
  'spelling-bee': []
};

export function getOpponents(gameId) {
  return AI_OPPONENTS[gameId] || [];
}

export function getOpponent(gameId, opponentId) {
  return getOpponents(gameId).find((opponent) => opponent.id === opponentId) || null;
}

export function getOpponentByDifficulty(gameId, difficulty) {
  return getOpponents(gameId).find((opponent) => opponent.difficulty === difficulty) || null;
}

export function getQuickOpponent(gameId) {
  return getOpponentByDifficulty(gameId, 'regular') || getOpponents(gameId)[0] || null;
}

export function getOpponentById(opponentId) {
  for (const list of Object.values(AI_OPPONENTS)) {
    const found = list.find((opponent) => opponent.id === opponentId);
    if (found) return found;
  }
  return null;
}

export function opponentForSeat(opponent) {
  if (!opponent) return null;
  return {
    sessionId: `ai:${opponent.id}`,
    nickname: opponent.name,
    isAI: true,
    opponentId: opponent.id,
    difficulty: opponent.difficulty,
    avatar: opponent.avatar,
    accent: opponent.accent || '#5eead4'
  };
}

export function isAiSeat(seat) {
  return Boolean(
    seat &&
      typeof seat === 'object' &&
      (seat.isAI === true ||
        (typeof seat.sessionId === 'string' && seat.sessionId.startsWith('ai:')))
  );
}
