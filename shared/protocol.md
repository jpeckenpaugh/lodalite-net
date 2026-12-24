# Wire protocol and data model

Frozen contract for the static site and the Cloudflare Worker. Use constants from
`shared/protocol.js` rather than string literals where practical.

## Identity

- Every browser tab gets a `sessionId` (`crypto.randomUUID()`, stored in `sessionStorage`).
- The nickname is stored in `localStorage` and is generated from the safe word lists
  in `shared/names.js` (`AdjectiveNounNN`, e.g. `BraveOtter42`). There is no name input.
- Two participants with the same nickname are still distinct because all actions and
  targeting use `sessionId`.
- The Worker validates the session id with `isValidSessionId` and the nickname with
  `isValidName` (replaces an invalid name via `generateName`, or rejects). Clients always
  send valid values.

## Endpoints (Worker `wire.lodalite.net`)

- `GET /health` -> `200 {"ok":true,"service":"lodalite-wire"}`
- `GET /ws/lobby?game=<game>&session=<id>&name=<name>` -> LobbyDO for that game.
- `GET /ws/lobby?game=<game>&hub=1` -> read-only hub observer (not counted as a player).
- `GET /ws/table?game=<game>&table=<tableId>&session=<id>&name=<name>&mode=visitor|join|watch`
  -> TableDO for that table. Unknown/missing table closes with an error message.

All non-health routes require `Upgrade: websocket`; otherwise return `426`.

## Lobby Durable Object (`LobbyDO`, one per game)

State persisted in DO storage where practical (hibernation WebSockets recommended):
`nextNumber` (per-game table number counter starting at 1), `tables` summaries,
`invites` keyed by target session id with an expiry (`INVITE_TTL_MS`), and `alarm`.

AI-opponent tables are created via `{type:'startAiMatch', game, opponentId}` from a
lobby socket. The sender hosts seat 0; seat 1 is the occupied AI seat from
`shared/opponents.js` (`{sessionId:'ai:<opponentId>', nickname, isAI:true,
opponentId, difficulty, avatar, accent}`). AI seats are excluded from human player
listings/counts; table summaries and `tableState` seats carry the AI metadata so
clients can render the recurring opponent. Rematch requires only the human host's
vote in an AI match.

A table summary stored in the lobby directory:

```js
{
  tableId,            // `${game}-${number}` e.g. "tic-tac-toe-1"
  number,             // integer shown as "Table 3"
  game,
  hostSessionId,
  hostName,
  seats: [ { sessionId, nickname, reserved?: true } | null, null ],
  occupied,           // confirmed seated players (0-2)
  reserved,           // pending invite reservations (0-1)
  open,               // 2 - occupied - reserved
  status,             // 'waiting' | 'playing' | 'finished'
  spectatorCount,
  createdAt
}
```

Seats may also be AI seats: `{ sessionId, nickname, isAI: true, opponentId,
difficulty, avatar, accent }` (no socket; the host browser runs AI turns). AI seats
count as occupied seats for table status/join rules but never as human players in
lobby/hub counts.

Participants shown in `players` are derived as the union of:
1. live lobby WebSocket connections (non-hub) -> `available`
2. seats across the lobby's tables -> `playing` (with `tableId`)
3. spectators across the lobby's tables -> `watching` (with `tableId`)

Playing/watching take precedence over available. Remove closed tables. Counts must drop
when sockets close / tables update.

`summary`:
```js
{
  game,
  players,        // unique connected participants (lobby + seats + spectators)
  available,
  openTables,     // waiting tables with open > 0 (joinable)
  totalTables,
  playingTables
}
```

Hub counts are derived from these summaries.

### Client -> LobbyDO

- `{type:'createTable'}` -> creates a table, seats sender as host (seat 0), returns
  `{type:'created', game, tableId, number}` to sender, broadcasts state.
- `{type:'invite', targetSessionId}` -> validates target is an available lobby
  participant, not self, and has no pending invite. Reuses a waiting table hosted by
  sender with an open seat if one exists, otherwise creates one (sender = host seat 0),
  reserves seat 1 for target (`reserved: true`), stores invite `{id, targetSessionId,
  targetName, fromSessionId, fromName, game, tableId, tableNumber, expiresAt}` and sets
  an alarm for expiry. Returns `{type:'invited', game, tableId, number,
  target:{sessionId,nickname}}` to sender. Sends target `{type:'invite', invite}` and
  includes `invite` in target's `lobbyState`.
- `{type:'acceptInvite'}` -> target only; converts the reservation into an occupied seat
  (via TableDO internal RPC), clears invite, broadcasts lobby state, and returns
  `{type:'inviteAccepted', game, tableId, number}` to target.
- `{type:'declineInvite'}` -> target only; releases the reserved seat (via TableDO),
  clears invite, notifies table host, broadcasts lobby state, returns
  `{type:'inviteDeclined'}`.
- `{type:'resync'}` -> resend `lobbyState`.

On invite timeout (alarm/expiry): release reserved seat via TableDO, remove invite,
send `{type:'invite', invite:null}` / updated `lobbyState` to target, notify host.

### LobbyDO -> Client

- `{type:'lobbyState', game, you:{sessionId,nickname}|null, players, tables, invite,
  summary}`
  - `players`: `[{sessionId, nickname, status:'available'|'playing'|'watching', tableId?}]`
  - `tables`: summaries (non-closed)
  - `invite`: pending invite for this session or `null`
- `{type:'summary', game, summary}` for hub observers (also include updated summary in
  lobbyState and broadcast to lobby clients when counts change).
- `{type:'invite', invite}` (or null when cancelled/accepted/expired).
- `{type:'created' | 'invited' | 'inviteAccepted' | 'inviteDeclined', ...}` responses.
- `{type:'error', code, message}`.

## Table Durable Object (`TableDO`, one per table)

Keyed by `${game}:${tableId}`. State includes `game, tableId, number, hostSessionId,
hostName, seats, status, gameState (latest host state or null), rematchVotes,
spectators (derived from connections), createdAt`. Persist table metadata/state in DO
storage; use hibernation WebSockets with attachment `{sessionId, nickname, role, mode}`
where `role` is `host|guest|spectator|visitor`.

Role rules:
- On connect, server sends `tableState` snapshot immediately (including latest
  `gameState` for spectators/visitors who arrive mid-game).
- `mode=watch` starts as `spectator`; `mode=join` automatically tries `takeSeat`;
  `mode=visitor` connects as `visitor` (not counted in spectators, can see snapshot) and
  waits for `takeSeat` or `watch`. Seated sessions always connect as `host`/`guest`.
- `takeSeat`: if session already in a seat -> error; if its own reserved seat exists ->
  promote to occupied; else fill an open seat. When both seats occupied, set status
  `playing`, clear `gameState`, clear rematch votes, broadcast. Host client then
  initializes game state and sends `state`. Seated non-host = `guest`.
- `watch`: non-seated connections become `spectator`, counted in `spectatorCount`,
  update lobby.
- `leave`: host -> close table (`closed` with reason `host_left`); guest -> vacate seat,
  reset match to waiting (host stays), clear gameState/rematch votes; spectator/visitor
  just disconnect. Explicit leave is sent by clients before navigating back to lobby.
- Socket close without explicit leave: host -> close table (`host_left`); guest ->
  vacate seat and reset to waiting; spectators removed. If a session reconnects while
  still seated (same sessionId), allow it to resume its role.
- `moveRequest {move}`: only from a seated player while `status === 'playing'`. Relay to
  the host as `{type:'moveRequest', fromSessionId, fromName, move}`. Never from
  spectators/visitors. Do not apply/validate game rules server-side.
- `state {state}`: only from the host session while seated and not closed. Store as
  `gameState`, update status (`state.status === 'finished'` -> `finished`, else
  `playing`), broadcast snapshot to everyone (or relay state to non-host + snapshot to
  all; pick one consistent behavior so clients converge).
- `rematchVote`: only from seated players while `status === 'finished'`. Record vote;
  when both seated players have voted, set status `playing`, clear `gameState`, clear
  votes, broadcast so host initializes a fresh round.
- `{type:'resync'}` -> resend `tableState`.

### TableDO -> Client

- `{type:'tableState', table:{ game, tableId, number, hostSessionId, hostName, seats,
  occupied, reserved, open, status, spectatorCount, spectators, rematchVotes, gameState, createdAt }
  , you:{sessionId, nickname, role}}`
  - `seats`: `[seat0, seat1]`, each `{sessionId,nickname,reserved?:true}|null`
  - `spectatorCount`: number of connected spectators (not visitors, not players)
  - `spectators`: `[{sessionId,nickname}]` for connected spectators (used by the participants drawer)
  - `rematchVotes`: array of sessionIds who voted
- `{type:'moveRequest', fromSessionId, fromName, move}` (to host only)
- `{type:'notice', message, level}` (optional toast)
- `{type:'closed', reason}` then close sockets
- `{type:'error', code, message}`

Table changes (seats/status/spectators/invites/close) must update the LobbyDO directory
via internal RPC so lobby listings and hub counts stay current. LobbyDO creates table
via `TableDO /internal/init`; TableDO calls `LobbyDO /internal/table-update` and
`/internal/table-closed`. LobbyDO calls TableDO internal endpoints to reserve, accept,
release invites (`/internal/reserve-seat`, `/internal/accept-seat`,
`/internal/release-seat`), which also broadcast a fresh `tableState`.

## Game engines (`js/games/*`)

Pure, DOM-free ES modules with this interface; the host browser is authoritative:

```js
engine.id            // matches game id
engine.name
engine.createState() // returns JSON-serializable initial state with round: 1
engine.legalMoves(state) // returns array of serializable move objects; [] when finished
engine.applyMove(state, move, seatIndex) // validates; returns new state (does not mutate)
engine.describeMove?.(state, move) // optional short label
```

State always includes:
```js
{ game, board, turn /* 0|1 */, status: 'playing'|'finished', winner: null|0|1, round }
```
(Tic-Tac-Toe may also have `winningLine`, `moveCount`; Checkers has `mustContinueFrom`,
`pliesSinceCapture` etc.) Illegal moves throw an `Error` with a clear message.

Tic-Tac-Toe: 3x3, seat 0 = X, seat 1 = O; move `{type:'place', index}`.
Checkers: 8x8 American checkers with mandatory captures, consecutive jumps by the same
piece (`mustContinueFrom`), crowning on the far row, no-move loss; move
`{from:[r,c], to:[r,c]}` (one slide or one jump step).

## Client shell and routes

The static site is a single fullscreen SPA shell served identically at `/`, `/lobby.html`
and `/table.html`, using the History API for navigation without reloads:

- `/` — Home (game selection)
- `/lobby.html?game=<id>` — Lobby
- `/table.html?game=<id>&table=<tableId>` — Table (legacy share/invite links remain valid)
- Table routes accept `&mode=join` (auto take seat) or `&mode=watch` (auto spectator);
  a plain share link shows the board and lets the visitor choose an open seat or watch.
- URL query `wire=ws://...` may override the Wire base URL (for local E2E); otherwise
  `js/config.js` uses `wss://wire.lodalite.net` in production and
  `ws://<localhost>:8787` on localhost.
