# Lodalite Game Hub

Multiplayer Tic-Tac-Toe and Checkers at [lodalite.net](https://lodalite.net/). No accounts, no free-text names: every browser gets a safe auto-generated nickname (like `BraveOtter42`) remembered locally, plus a per-tab session id.

## What's here

- **Static site (GitHub Pages, `lodalite.net`)**: `index.html`, `lobby.html`, `table.html`, `css/`, `js/`, `shared/`, `CNAME`, `.nojekyll`.
- **Wire (Cloudflare Worker, `wss://wire.lodalite.net`)**: `wire/` with Wrangler config, Worker router, and Durable Objects.
  - `LobbyDO` — one per game: presence, invites (30s expiry), table directory, and summaries used by the hub.
  - `TableDO` — one per table: WebSocket seats/roles, spectator snapshots, move relay, rematch votes, close semantics.
- **Game rules (host browser is authoritative)**: `js/games/` pure ES modules for Tic-Tac-Toe and Checkers (mandatory captures, consecutive jumps, crowning).
- **Spec/design**: `concept.md` (project brief), `shared/protocol.md` (frozen wire/identity/engine contract), `shared/protocol.js` and `shared/names.js` shared by site and Worker.

## Run locally

```sh
npm install                 # root dev deps (Playwright)
npm --prefix wire install   # Wrangler for Wire
npm run dev:wire            # Worker on ws://localhost:8787
npm run dev:site            # static site on http://localhost:8000
```

Open `http://localhost:8000/`. On localhost the site automatically points Wire at `ws://localhost:8787`; use a `?wire=ws://host:port` query param to override. The table share link/QR includes the current origin.

## Tests

```sh
npm run test:games          # game engine unit tests (Node test runner)
npm --prefix wire test      # Worker + Durable Object integration tests (real WebSockets)
npm run test:e2e            # Playwright acceptance tests (starts local Wire + static server)
```

`npm run test:e2e` runs the three-browser acceptance flow: Alice invites Bob in Tic-Tac-Toe, Bob accepts and moves after Alice opens, Carol observes mid-game and cannot move, players finish and rematch, and the lobby updates when the host leaves and the table closes. It also covers the share-link chooser, live hub counts, safe names, and Checkers via public Join (mandatory capture, triple jump, crowning).

## Deploy

```sh
npm run deploy:wire         # wrangler deploy from wire/ -> wire.lodalite.net custom domain
git push origin main        # GitHub Pages builds from main/ (legacy source, root)
```

Cloudflare account id and the `wire.lodalite.net` custom domain route live in `wire/wrangler.jsonc`. No secrets or API tokens are committed; Wrangler uses the local authenticated session.

## Notes

- Names are generated from `shared/names.js` word lists; clients never send free text, and the Worker sanitizes invalid names server-side.
- Session ids live in `sessionStorage` (one per tab) and nicknames in `localStorage`, so same-named participants in different tabs remain distinct.
- Spectators see the latest host-published board immediately, including mid-game; the relay ignores move requests from non-seated connections and board updates from anyone but the host.
- Host leaving (or disconnecting) closes the table and notifies everyone with a reason; guest leaving releases the seat and returns the table to waiting.
