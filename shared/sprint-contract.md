# Play anytime sprint contract

Authoritative integration contract for subagents. Do not edit files outside your
assigned ownership. Existing human behavior/tests must keep working.

## Shared identities (`shared/opponents.js`)

- `AI_OPPONENTS`, `AI_DIFFICULTIES`, `AI_DIFFICULTY_LABELS`, `getOpponents(gameId)`,
  `getOpponent(gameId, opponentId)`, `getQuickOpponent(gameId)`, `getOpponentById(id)`,
  `opponentForSeat(opponent)`, `isAiSeat(seat)`.
- AI seat shape: `{ sessionId: 'ai:<opponentId>', nickname, isAI: true, opponentId,
  difficulty: 'easy'|'regular'|'pro', avatar, accent }`.
- Three per game; Quick Play = regular opponent.

## Games and protocol

`GAMES` / `GAME_IDS` in `shared/protocol.js` now include `tic-tac-toe`, `checkers`,
`chess`, `gem-miner` (`gem-miner` has `solo: true`).

### AI tables (Worker changes)

- `LOBBY_IN.START_AI_MATCH = 'startAiMatch'`; client sends
  `{type:'startAiMatch', game, opponentId}` to LobbyDO.
- LobbyDO validates game + `getOpponent(game, opponentId)` (else error
  `INVALID_OPPONENT`), creates a table with seat 0 = human sender, seat 1 =
  `opponentForSeat(opponent)` occupied, `occupied: 2`, `open: 0`, status `playing`.
  TableDO `/internal/init` must accept a full two-seat init with the AI seat and
  start status playing; no invite reservation. Reuse `{type:'created', game, tableId,
  number}` response to sender; broadcast lobby state. Table appears in directory so
  spectators can Watch/Observe.
- `cloneSeats` in `wire/src/util.js` preserves AI metadata fields (`isAI`, `opponentId`,
  `difficulty`, `avatar`, `accent`) for seats; validate string/enum/boolean types.
- Lobby human counts/list (`players`, `summary.players`, `available`, hub counts)
  exclude AI seats (`isAiSeat`). Tables count still includes AI tables. Human table
  cards show AI seat metadata.
- TableDO rematch: for an AI match, the human host's rematch vote is sufficient
  (AI implicitly accepts); human-vs-human still requires both seated humans. Restart
  clears gameState/rematchVotes, status playing, broadcasts. AI seats never send
  sockets/moveRequests.
- TableDO snapshots already include `spectators`; seats include AI metadata via
  `tableSummary`/cloneSeats.
- Keep all existing tests passing; add Worker tests for AI tables, excluded human
  counts, AI rematch single vote, spectator watching AI table, host close/guest logic.

## Gem Miner (`js/games/gem-miner.js`)

Pure, DOM-free engine module exporting `gemMiner` (and default):

```js
id: 'gem-miner', name: 'Gem Miner', size: 8, mines: 10, safeTotal: 54
createState(round = 1, options = {})
// options: { mode: 'solo'|'duel' (default 'duel'), size=8, mines=10, seed? }
legalMoves(state)
applyMove(state, move, seatIndex)
```

- `board`: flat array length size*size (64) of cells
  `{ mine: boolean, revealed: boolean, flagged: boolean, adjacent: number }`.
  Before first reveal mines are not placed (`minesPlaced: false`, all mine false,
  adjacent 0); `seed` is an integer; on first `{type:'reveal', index}` place exactly
  `mines` deterministically from `seed` excluding the clicked index, compute adjacent
  counts, set `minesPlaced: true`. Guarantees first reveal safe. Tests may pass a fixed
  `seed` via options.
- Moves: `{type:'reveal', index}` on hidden unflagged cell; `{type:'flag', index}`
  toggles flag on hidden cell (no turn change, no win check). Revealed moves apply
  flood-fill expansion of adjacent-0 region including numbered border cells.
- State: `{game:'gem-miner', mode, size, minesTotal, safeTotal, board, seed,
  minesPlaced, turn, status:'playing'|'finished', winner:null|0|1,
  result:null|'cleared'|'mine', round, moveCount, revealedSafe, mineIndex?, lastMove}`.
- Solo (`mode:'solo'`): turn always 0; revealing all safe tiles -> finished,
  result 'cleared', winner 0; revealing a mine -> finished, result 'mine',
  winner null. No second seat needed.
- Duel (`mode:'duel'`): turn 0 starts; after each successful reveal (including flood
  expansion) turn passes to 1-seat; revealing a mine ends immediately: result 'mine',
  winner = 1-seat; revealing the last safe tile ends immediately: result 'cleared',
  winner = seat (the revealer). Flags never pass turn.
- `legalMoves` returns `[]` when finished; include reveal moves for hidden unflagged
  and flag moves for hidden cells. `applyMove` validates seat === state.turn, never
  mutates, JSON-serializable output, throws clear Error on illegal move.

## Chess (`js/games/chess.js`)

Pure, DOM-free module exporting `chess` (and default):

```js
id: 'chess', name: 'Chess'
createState(round = 1)
legalMoves(state)
applyMove(state, move, seatIndex)
```

- `board`: 8x8 `board[row][col]`; seat 0 = White at bottom (rows 6-7 pawns row 6),
  seat 1 = Black at top (pawns row 1); pieces null or `{ type: 'p'|'n'|'b'|'r'|'q'|'k', seat: 0|1 }`.
  Dark/light squares not restricted; use standard chess.
- Move: `{ from:[r,c], to:[r,c], promotion?: 'q'|'r'|'b'|'n' }`.
  Pawn promotion generates four moves (one per promotion piece); `applyMove` requires
  a valid promotion for promotion moves. Castling represented as king two-square move
  from/to (engine moves rook, updates rights, requires not in check/path safe/rights).
  En passant captured via `enPassant` target. Update castling rights (king/rook moves,
  rook captured), halfmove clock, fullmove, lastMove, position repetition counts.
- State: `{game:'chess', board, turn:0|1, status:'playing'|'finished', winner:null|0|1,
  result:null|'checkmate'|'stalemate'|'insufficient'|'fifty-move'|'threefold'|'resign'?,
  inCheck:boolean, castling:{0:{K,Q},1:{K,Q}}, enPassant:null|[r,c],
  halfmoveClock, fullmove, positionCounts:{[key]:number}, lastMove, round, moveCount}`.
- End conditions: checkmate -> finished, winner = other seat, result 'checkmate';
  stalemate -> draw; insufficient material (K vs K, K+minor vs K, K+B vs K+B same
  color) -> draw; halfmoveClock >= 100 -> 'fifty-move'; threefold repetition ->
  'threefold'. Never allow a move leaving own king in check. `legalMoves([])` when
  finished; `applyMove` validates seat/legal/promotion, never mutates, throws on illegal.
- Tests: initial moves, per-piece movement/blocking, check/checkmate, stalemate,
  castling both sides + blocked/through check, en passant, all promotions, pins,
  insufficient/50-move/threefold, immutability, JSON round-trip. Run with
  `node --test tests/games/chess.test.js` (root package is `type: module`; no deps).

## AI module (`js/ai/index.js`)

```js
export function chooseMove(gameId, difficulty, state, seatIndex)
```
- Returns a legal move object from the game engine's `legalMoves(state)` (or `null`
  if no moves/finished). Must never throw for playing states; validate against legal
  moves; use engine.applyMove for simulations.
- Tic-Tac-Toe/Checkers/Chess/Gem Miner duel. `difficulty`: 'easy'|'regular'|'pro'.
  Easy: legal, random with occasional mistakes (may choose suboptimal). Regular:
  simple tactics/avoid obvious blunders (TTT win/block, checkers capture/avoid
  hanging, chess material/one-ply safety, gem-miner simple safe/risk heuristic).
  Pro: stronger (TTT minimax perfect; checkers deeper search/capture chain awareness;
  chess alpha-beta search depth ~2-3 with material/position eval and checkmate
  preference; gem-miner constraint/deduction or probability over visible info only).
- Gem Miner AI: MUST use only information visible to a human: never read
  `mine`/`adjacent` of unrevealed cells and never use `seed`. Sanitize state first
  (strip mine/adjacent/seed for hidden cells) so hidden mine layouts cannot affect
  choice. Easy random hidden tile; Regular simple safe/risk heuristics based on
  revealed numbers; Pro stronger deduction/probability. Return reveal move (flag
  optional but if returning flag, state turn doesn't change; okay, host reschedules).
- `chooseMove` deterministic when possible or uses Math.random; tests should stub
  Math.random where needed. Tests in `tests/ai/*.test.js` run via `node --test`.

## Client/UI integration

- Home: four game tiles with distinct artwork (chess, gem-miner added to
  `js/art.js`); all four fit viewport at 320x568 through 1920x1080 without document
  scroll; grid adapts (mobile single column 2/4? must fit all four in viewport —
  e.g., 2x2 grid on desktop/tablet, compact 2x2 on mobile or scroll-free grid).
- Lobby: Quick Play visible always (even empty), solo button alongside for Gem Miner;
  AI opponent listings (3 per game) separate from human players/counts, showing avatar,
  name, AI label and difficulty; clicking opens AI match via `startAiMatch` with that
  opponentId; Quick Play uses Regular. Preserve Create Table, Invite (human context
  menu), Join, Watch. AI tables in table cards show AI seat identity; human counts
  separate. Mobile drawer includes AI opponents; desktop collapsible sidebar includes
  them.
- Table: AI seat card shows avatar, name, AI label and difficulty. Host schedules AI
  turns with a short natural pause (~500ms) via `chooseMove`, applies with same
  engine validation, sends state via Wire; cancels timers on state change/rematch/
  end/leave/deactivate; shows "thinking" state naturally. Solo Gem Miner route
  `/table.html?game=gem-miner&mode=solo` is local/private (no Wire table, no public
  listing, no share), supports reveal/flag/restart, results/rematch (Play again).
  Chess renders Unicode pieces in 8x8 board with legal move highlighting and promotion
  choice; Gem Miner renders 8x8 tiles with revealed counts/flags/mines, touch/mouse
  reveal + flag mode toggle, restart in solo/duel. Results modal works for all games;
  rematch preserves AI opponent.
- Existing human flows, share links, presence, overlays, responsive orientation
  invariants and tests must keep passing.
