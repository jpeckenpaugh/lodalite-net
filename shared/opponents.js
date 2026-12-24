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
  ]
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
