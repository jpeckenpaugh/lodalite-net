# Lodalite Game Hub

Fifty games: Tic-Tac-Toe, Checkers, Chess, Gem Miner, Xiangqi, Siziqi, Solitaire, Euchre, Reversi, Nine Men’s Morris, Backgammon, Dots and Boxes, Word Hunt, Gin Rummy, Battleship, Hearts, Crazy Eights, Liar’s Dice, and 12 more — Hex, Onitama, Abalone, Blokus, Tsuro, Love Letter, Skull, Farkle, FreeCell, 2048, KenKen, and Spelling Bee — at [lodalite.net](https://lodalite.net/). No accounts, no free-text names: every browser gets a safe auto-generated nickname (like `BraveOtter42`) remembered locally, plus a per-tab session id.

## What's here

- **Fullscreen SPA shell (GitHub Pages, `lodalite.net`)**: `index.html`, `lobby.html`, and `table.html` are the same app shell; `js/app.js` boots a viewport-bound game client with a persistent HUD, contextual action bar, overlays, drawers, notifications, and History API routing.
  - `js/router.js` — History API routes; legacy `/`, `/lobby.html?game=…`, and `/table.html?game=…&table=…` links stay valid.
  - `js/shell.js` — HUD, identity popover, settings drawer, fullscreen control, connection indicator, action bar.
  - `js/ui.js` — modals, drawers, popovers, context menus, confirm dialogs, notifications, status overlays, toasts with focus trapping and Escape/backdrop dismissal.
  - `js/session.js` / `js/settings.js` — per-tab session identity, remembered auto-generated name, persistent reduce-motion setting.
  - `js/wire-manager.js` — owns hub observers, lobby presence socket, and table socket independently of views.
  - `js/views/home.js`, `js/views/lobby.js`, `js/views/table.js` — game selection, lobby, gameplay/spectating.
  - `js/art.js`, `js/icons.js`, `js/table-render.js`, `css/app.css` — visual identity, inline icons/art, board renderer, responsive fullscreen styles.
- **Game rules (host browser is authoritative)**: `js/games/` pure ES modules for Tic-Tac-Toe, Checkers (mandatory captures, consecutive jumps, crowning), Chess (legal moves, castling, en passant, promotion, checkmate/stalemate/insufficient/50-move/threefold draws), Gem Miner (solo + duel Minesweeper with safe first reveal, flood expansion, flags), Xiangqi (Chinese chess with generals, advisors, elephants, horses, chariots, cannons, soldiers, flying general and checkmate/stalemate), Siziqi (7x6 gravity four-in-a-row), Solitaire (single-player Klondike with Draw 1/Draw 3 and unlimited/1/3 redeal rules; spectators can watch), Euchre (server-authoritative 4-seat partnership trick-taking with 1-4 humans/host-configured AI seats, hidden-info redaction, AI turns, and spectators), plus ten new games: Reversi, Nine Men’s Morris, Backgammon, Dots and Boxes, Word Hunt, Gin Rummy, Battleship (2-seat with AI/spectators), and Hearts, Crazy Eights, and Liar’s Dice (1 human vs 3 AI opponents with spectators), plus Spades (1 human vs 3 AI partners/opponents), Cribbage, Dominoes, Yacht, Gomoku, Quarto, Mancala, Chinese Checkers, Mahjong Solitaire (solo), plus Go (9×9), Ludo, Pentago, Quoridor, Set, Peg Solitaire, Sudoku, Hive, Word Duel, Coup, Hex, Onitama, Abalone, Blokus, Tsuro, Love Letter, Skull, Farkle, FreeCell, 2048, KenKen, and Spelling Bee.
- **AI opponents**: `shared/opponents.js` defines three recurring named opponents per game (Easy/Regular/Pro with avatar, AI label and difficulty). `js/ai/` implements `chooseMove(gameId, difficulty, state, seat)` for every game; the host browser validates and plays AI turns after a short pause via the same seat/move validation path as human moves. Quick Play starts the Regular opponent; AI opponents are also selectable individually from the lobby.
- **Wire (Cloudflare Worker, `wss://wire.lodalite.net`)**: `wire/` with Wrangler config, Worker router, and Durable Objects.
  - `HubDO` — one global aggregate: receives public lobby/presence updates, serves `/api/summary` (with a short shared cache), and broadcasts snapshots/updates over `/ws/hub` so browsers do not poll every lobby.
  - `LobbyDO` — one per game: presence, invites (30s expiry), table directory, `startAiMatch` AI-table creation, human counts excluding AI seats, and summaries pushed to the hub.
  - `PresenceDO` — one global presence store: heartbeats, leave/expiry, heartbeat response snapshot, and pushes to the hub.
  - `TableDO` — one per table: WebSocket seats/roles, AI seat metadata, spectator snapshots (including spectator identities for the drawer), move relay, rematch votes (host-only vote suffices in AI matches), close semantics.
- **Sprint features**: Quick Play always visible in lobbies, Solo Gem Miner (private/local, never listed in public lobbies), AI-opponent tables with stable identities carried through matches and rematches, Chess and Gem Miner boards in the fullscreen table, flag mode/right-click in Gem Miner, promotion chooser for Chess, four-tile adaptive home grid.
- **Spec/design**: `Sprint documents`: `concept.md`, `sprint.md`, `shared/protocol.md`, `shared/sprint-contract.md`; shared modules `shared/protocol.js`, `shared/names.js`, `shared/opponents.js` used by site and Worker.

## Run locally

```sh
npm install                 # root dev deps (Playwright)
npm --prefix wire install   # Wrangler for Wire
npm run dev:wire            # Worker on ws://localhost:8787
npm run dev:site            # static site on http://localhost:8000
```

Open `http://localhost:8000/`. On localhost the site automatically points Wire at `ws://localhost:8787`; use a `?wire=ws://host:port` query param to override. Table share links use the current origin and remain direct links into the SPA.

## Tests

```sh
npm run test:games          # game engine unit tests (Tic-Tac-Toe, Checkers, Chess, Gem Miner)
npm run test:ai             # AI opponent tests
npm --prefix wire test      # Worker + Durable Object integration tests (real WebSockets)
npm run test:e2e            # Playwright SPA + sprint acceptance suite (isolated Wire state)
npm test                    # all of the above
```

The Playwright suite covers the full SPA shell/routing/history, identity popover and settings, fullscreen, context-menu invitations with decline/accept, actionable invite notifications, mid-game spectating, share modal + QR, results/rematch, leave confirmation, both games played end-to-end, connection-interruption recovery, and responsive layouts at 320×568 through 1920×1080 including orientation changes and internal scrolling.

## Deploy

```sh
npm run deploy:wire         # wrangler deploy from wire/ -> wire.lodalite.net custom domain
git push origin main        # GitHub Pages builds from main/ (legacy source, root)
```

Cloudflare account id and the `wire.lodalite.net` custom domain route live in `wire/wrangler.jsonc`. No secrets or API tokens are committed; Wrangler uses the local authenticated session.

## Notes

- Names are generated from `shared/names.js` word lists; clients never send free text, and the Worker sanitizes invalid names server-side.
- Session ids live in `sessionStorage` (one per tab) and nicknames in `localStorage`, so same-named participants in different tabs remain distinct and identity persists across views.
- Spectators see the latest host-published board immediately, including mid-game; the relay ignores move requests from non-seated connections and board updates from anyone but the host.
- Host leaving (or disconnecting) closes the table and notifies everyone with a reason; guest leaving releases the seat and returns the table to waiting.
