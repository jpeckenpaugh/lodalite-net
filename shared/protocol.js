// Shared between the static site and the Wire Cloudflare Worker.
// Keep this file dependency-free and JSON-serializable-friendly.

export const GAMES = {
  'tic-tac-toe': {
    id: 'tic-tac-toe',
    name: 'Tic-Tac-Toe',
    tagline: 'Three in a row. Quick to learn, quick to rematch.',
    seats: 2
  },
  checkers: {
    id: 'checkers',
    name: 'Checkers',
    tagline: 'Mandatory captures, chain jumps, and crowning.',
    seats: 2
  },
  chess: {
    id: 'chess',
    name: 'Chess',
    tagline: 'Legal moves, special moves, checkmate and draws.',
    seats: 2
  },
  'gem-miner': {
    id: 'gem-miner',
    name: 'Gem Miner',
    tagline: 'Clear the safe tiles. Solo or head-to-head.',
    seats: 2,
    solo: true
  },
  xiangqi: {
    id: 'xiangqi',
    name: 'Xiangqi',
    tagline: 'Chinese chess with generals, cannons and flying generals.',
    seats: 2
  },
  siziqi: {
    id: 'siziqi',
    name: 'Siziqi',
    tagline: 'Drop four in a row.',
    seats: 2
  },
  solitaire: {
    id: 'solitaire',
    name: 'Solitaire',
    tagline: 'Classic Klondike, solo or with spectators.',
    seats: 1,
    singlePlayer: true
  },
  euchre: {
    id: 'euchre',
    name: 'Euchre',
    tagline: 'Four-seat partnership trick taking; 1-4 humans with AI seats.',
    seats: 4
  },
  hearts: {
    id: 'hearts',
    name: 'Hearts',
    tagline: 'Avoid the queen of spades and shoot the moon.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  'gin-rummy': {
    id: 'gin-rummy',
    name: 'Gin Rummy',
    tagline: 'Draw, meld, and knock with a clean hand.',
    seats: 2
  },
  'crazy-eights': {
    id: 'crazy-eights',
    name: 'Crazy Eights',
    tagline: 'Match suit or rank and empty your hand first.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  backgammon: {
    id: 'backgammon',
    name: 'Backgammon',
    tagline: 'Roll, race, hit blots, and bear off.',
    seats: 2
  },
  reversi: {
    id: 'reversi',
    name: 'Reversi',
    tagline: 'Flip your opponent’s discs and own the board.',
    seats: 2
  },
  'nine-mens-morris': {
    id: 'nine-mens-morris',
    name: 'Nine Men’s Morris',
    tagline: 'Form mills, remove stones, and trap your rival.',
    seats: 2
  },
  'dots-and-boxes': {
    id: 'dots-and-boxes',
    name: 'Dots and Boxes',
    tagline: 'Claim edges, close boxes, and keep the turn.',
    seats: 2
  },
  battleship: {
    id: 'battleship',
    name: 'Battleship',
    tagline: 'Hide your fleet and sink the enemy ships.',
    seats: 2
  },
  'liars-dice': {
    id: 'liars-dice',
    name: 'Liar’s Dice',
    tagline: 'Bluff your bids and call the challenge.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  'word-hunt': {
    id: 'word-hunt',
    name: 'Word Hunt',
    tagline: 'Race to find words in a shared letter grid.',
    seats: 2
  },
  spades: {
    id: 'spades',
    name: 'Spades',
    tagline: 'Bid your tricks, trump with spades, and avoid bags.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  cribbage: {
    id: 'cribbage',
    name: 'Cribbage',
    tagline: 'Discard, peg, and count your way to 121.',
    seats: 2
  },
  dominoes: {
    id: 'dominoes',
    name: 'Dominoes',
    tagline: 'Match the open ends and empty your hand.',
    seats: 2
  },
  yacht: {
    id: 'yacht',
    name: 'Yacht',
    tagline: 'Roll five dice and fill your scorecard.',
    seats: 2
  },
  gomoku: {
    id: 'gomoku',
    name: 'Gomoku',
    tagline: 'Connect five stones in a row on a 15×15 board.',
    seats: 2
  },
  quarto: {
    id: 'quarto',
    name: 'Quarto',
    tagline: 'Place the piece you are given and choose the next.',
    seats: 2
  },
  mancala: {
    id: 'mancala',
    name: 'Mancala',
    tagline: 'Sow stones, capture, and earn extra turns.',
    seats: 2
  },
  'chinese-checkers': {
    id: 'chinese-checkers',
    name: 'Chinese Checkers',
    tagline: 'Hop across the star and race to the far point.',
    seats: 2
  },
  mastermind: {
    id: 'mastermind',
    name: 'Mastermind',
    tagline: 'Crack the hidden four-peg color code.',
    seats: 1,
    singlePlayer: true
  },
  'mahjong-solitaire': {
    id: 'mahjong-solitaire',
    name: 'Mahjong Solitaire',
    tagline: 'Match free tiles and clear the layered turtle.',
    seats: 1,
    singlePlayer: true
  }  ,
  go: {
    id: 'go',
    name: 'Go',
    tagline: 'Claim territory and capture stones on a 9×9 board.',
    seats: 2
  },
  ludo: {
    id: 'ludo',
    name: 'Ludo',
    tagline: 'Roll, race, capture, and bring all four tokens home.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  pentago: {
    id: 'pentago',
    name: 'Pentago',
    tagline: 'Place a marble, twist a quadrant, and make five.',
    seats: 2
  },
  quoridor: {
    id: 'quoridor',
    name: 'Quoridor',
    tagline: 'Race your pawn and place walls to block your rival.',
    seats: 2
  },
  set: {
    id: 'set',
    name: 'Set',
    tagline: 'Spot three cards that match or differ in every feature.',
    seats: 2
  },
  'peg-solitaire': {
    id: 'peg-solitaire',
    name: 'Peg Solitaire',
    tagline: 'Jump pegs until one remains in the center.',
    seats: 1,
    singlePlayer: true
  },
  sudoku: {
    id: 'sudoku',
    name: 'Sudoku',
    tagline: 'Fill the grid so every row, column, and box has 1–9.',
    seats: 1,
    singlePlayer: true
  },
  hive: {
    id: 'hive',
    name: 'Hive',
    tagline: 'Surround the enemy queen with shifting insect tiles.',
    seats: 2
  },
  'word-duel': {
    id: 'word-duel',
    name: 'Word Duel',
    tagline: 'Build crossword words from your rack on a 15×15 board.',
    seats: 2
  },
  coup: {
    id: 'coup',
    name: 'Coup',
    tagline: 'Bluff your influence, challenge rivals, and be the last standing.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  }  ,
  hex: {
    id: 'hex',
    name: 'Hex',
    tagline: 'Connect your two sides of the rhombus before your rival.',
    seats: 2
  },
  onitama: {
    id: 'onitama',
    name: 'Onitama',
    tagline: 'Master five move cards and capture the rival master.',
    seats: 2
  },
  abalone: {
    id: 'abalone',
    name: 'Abalone',
    tagline: 'Push rival marbles off the hexagonal board.',
    seats: 2
  },
  blokus: {
    id: 'blokus',
    name: 'Blokus',
    tagline: 'Fit polyomino pieces corner to corner and claim the board.',
    seats: 2
  },
  tsuro: {
    id: 'tsuro',
    name: 'Tsuro',
    tagline: 'Lay path tiles and keep your pawn on the board.',
    seats: 2
  },
  'love-letter': {
    id: 'love-letter',
    name: 'Love Letter',
    tagline: 'Outwit rivals with a hand of one card and win favor.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  skull: {
    id: 'skull',
    name: 'Skull',
    tagline: 'Bluff with roses, dare with skulls, and win the bid.',
    seats: 4,
    singlePlayer: true,
    localAi: true
  },
  farkle: {
    id: 'farkle',
    name: 'Farkle',
    tagline: 'Push your luck with six dice and bank before you bust.',
    seats: 2
  },
  freecell: {
    id: 'freecell',
    name: 'FreeCell',
    tagline: 'Sort every card to the foundations using four free cells.',
    seats: 1,
    singlePlayer: true
  },
  2048: {
    id: '2048',
    name: '2048',
    tagline: 'Slide and merge tiles to reach 2048.',
    seats: 1,
    singlePlayer: true
  },
  kenken: {
    id: 'kenken',
    name: 'KenKen',
    tagline: 'Solve the Latin square with arithmetic cages.',
    seats: 1,
    singlePlayer: true
  },
  'spelling-bee': {
    id: 'spelling-bee',
    name: 'Spelling Bee',
    tagline: 'Build words from seven letters and find the pangram.',
    seats: 1,
    singlePlayer: true
  }
};

export const GAME_IDS = Object.keys(GAMES);

export const INVITE_TTL_MS = 30000;

export const TABLE_STATUS = {
  WAITING: 'waiting',
  PLAYING: 'playing',
  FINISHED: 'finished',
  CLOSED: 'closed'
};

export const PLAYER_STATUS = {
  AVAILABLE: 'available',
  PLAYING: 'playing',
  WATCHING: 'watching'
};

export const ROLES = {
  HOST: 'host',
  GUEST: 'guest',
  SPECTATOR: 'spectator',
  VISITOR: 'visitor'
};

// Client -> LobbyDO
export const LOBBY_IN = {
  CREATE_TABLE: 'createTable',
  START_AI_MATCH: 'startAiMatch',
  START_SOLO_TABLE: 'startSoloTable',
  START_EUCHRE_TABLE: 'startEuchreTable',
  INVITE: 'invite',
  ACCEPT_INVITE: 'acceptInvite',
  DECLINE_INVITE: 'declineInvite',
  RESYNC: 'resync'
};

// LobbyDO -> Client
export const LOBBY_OUT = {
  LOBBY_STATE: 'lobbyState',
  SUMMARY: 'summary',
  CREATED: 'created',
  INVITED: 'invited',
  INVITE_ACCEPTED: 'inviteAccepted',
  INVITE_DECLINED: 'inviteDeclined',
  ERROR: 'error'
};

// Client -> TableDO
export const TABLE_IN = {
  TAKE_SEAT: 'takeSeat',
  WATCH: 'watch',
  LEAVE: 'leave',
  MOVE_REQUEST: 'moveRequest',
  DRAFT: 'draft',
  STATE: 'state',
  REMATCH_VOTE: 'rematchVote',
  RESYNC: 'resync'
};

// TableDO -> Client
export const TABLE_OUT = {
  TABLE_STATE: 'tableState',
  MOVE_REQUEST: 'moveRequest',
  DRAFT: 'draft',
  NOTICE: 'notice',
  CLOSED: 'closed',
  ERROR: 'error'
};

export const ERRORS = {
  BAD_REQUEST: 'BAD_REQUEST',
  INVALID_GAME: 'INVALID_GAME',
  INVALID_NAME: 'INVALID_NAME',
  INVALID_SESSION: 'INVALID_SESSION',
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
  TABLE_CLOSED: 'TABLE_CLOSED',
  SEAT_UNAVAILABLE: 'SEAT_UNAVAILABLE',
  NOT_INVITED: 'NOT_INVITED',
  INVITE_PENDING: 'INVITE_PENDING',
  NO_INVITE: 'NO_INVITE',
  PLAYER_UNAVAILABLE: 'PLAYER_UNAVAILABLE',
  NOT_SEATED: 'NOT_SEATED',
  NOT_HOST: 'NOT_HOST',
  NOT_PLAYING: 'NOT_PLAYING',
  CANNOT_INVITE_SELF: 'CANNOT_INVITE_SELF',
  ALREADY_SEATED: 'ALREADY_SEATED',
  INVALID_OPPONENT: 'INVALID_OPPONENT'
};

export const CLOSE_REASONS = {
  HOST_LEFT: 'host_left',
  TABLE_CLOSED: 'table_closed'
};

export function isGameId(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAMES, value);
}

export function isValidSessionId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}
