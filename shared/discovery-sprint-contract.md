# Lodalite discovery & identity sprint contract

Source brief: `sprint.md` (game discovery, player identity, local artwork, INDEX
docking). PM has installed pinned dev dependencies in `package.json` /
`package-lock.json` and added CSS links for `css/sprint-discovery.css`,
`css/sprint-identity.css`, and `css/index-dock.css` to all three HTML shells.
Do not edit `package.json`/`package-lock.json` (PM adds npm scripts at
integration). Do not commit/push. Do not edit another agent's owned files.

## Shared foundations already created by PM

- `shared/avatar.js` — dependency-free recipe validation:
  `AVATAR_VERSION`, `AVATAR_LOOK_KEYS`, `AVATAR_OPTIONS`,
  `sanitizeAvatarLook`, `sanitizeAvatarRecipe`, `parseAvatarRecipe`,
  `avatarRecipeKey`, `avatarForOpponent(gameId, opponent)`,
  `defaultHumanRecipe(seed)`. Recipe shape:
  `{ v:1, style:'voxel-art'|'voxel-bot', seed, look? }`.
  Human recipes use `voxel-art` + `look`; AI recipes use deterministic
  `voxel-bot` + seed from `avatarForOpponent`.
- `shared/catalog.js` — single registry `GAME_CATALOG`, `GAME_CATALOG_LIST`,
  `GAME_FILTERS` (all/favorites/board/cards/puzzles/dice/words),
  `getCatalogEntry`, `findCatalogGames`, `capabilityLabels`. Entries include
  `id, name, tagline, aliases, family, seats, singlePlayer, localAi,
  modes:{solo,ai,online,watch}`. Catalog agent may refine it.
- Pinned deps available: `@dicebear/core@10.7.0`, `@dicebear/styles@10.6.0`,
  `esbuild@0.28.2`, `@iconify-json/lucide@1.2.169`,
  `@iconify-json/game-icons@1.2.4`, `@iconify-json/fluent-emoji@1.2.7`.
- Existing INDEX bridge: `js/index-bridge.js` exposes
  `window.lodaliteIndex.getContext()` and dispatches `lodalite:route`.
  Existing INDEX experience lives in `../idx-getops-net/experiences/lodalite.js`.

## Agent ownership & deliverables

### 1. INDEX dock + discovery agent (cross-repo)

Owns:
- `idx-getops-net`: `idx.js`, `experiences/lodalite.js`,
  `experiences/lodalite-guides/index.js` (only if needed),
  `scripts/lodalite-experience.test.mjs`,
  `scripts/lodalite-content-audit.test.mjs` (only if needed).
- `lodalite-net`: `index.html`, `lobby.html`, `table.html`,
  `js/index-bridge.js`, `js/router.js` (only if needed), `css/index-dock.css`,
  `tests/index-bridge.test.js`, `tests/e2e/spa.spec.js` (only index-bridge /
  INDEX dock test additions).

Deliverables:
1. **Dock INDEX in the HUD** on all three shells (add a HUD dock slot, e.g.
   `#idx-dock`). Move the injected `#idx-agent` host into the HUD slot once it
   appears (MutationObserver/retry), mark it docked, and style it so it is a
   compact HUD control (not fixed bottom-right). Open on request in a
   dismissible drawer/panel anchored to the HUD; include a close control,
   Escape/outside-click dismissal, and restore focus to the initiating control
   on close. Must never intercept taps on the rightmost Euchre card, Players,
   home tiles, or action bar at 390×844 / landscape. Keep avatar/INDEX working
   when dock slot/JS is absent. Coordinate with `idx.js` core if a docked mode
   hook is needed; keep existing INDEX tests passing.
2. **Discovery bridge**: expose public `window.lodaliteIndex` methods:
   `getContext()`, `getCatalog()` (from `shared/catalog.js`),
   `getAvailability()` (public per-game summaries `{players, openTables,
   totalTables, playingTables, available}` from `lodalite:summary` events),
   `openGame(id, {intent})` (navigate to lobby, optionally with
   `intent=quick|create|solo`), and keep `lodalite:route`. Listen for
   `lodalite:summary` events dispatched by WireManager. No private game state.
3. **INDEX experience discovery**: update `experiences/lodalite.js` to use
   bridge catalog/availability when present (fallback to guide data):
   - find games by family, player count, and availability (e.g. “2 player card
     game”, “available games”, “solo puzzle”, “board games for 2”);
   - explain rules/controls/advice as before;
   - show a confirmation panel before opening/starting/joining a game; buttons
     for Open lobby / Quick Play / Create Table / Solo where supported, calling
     `openGame(id, {intent})` only after confirmation;
   - keep aliases/families working; update tests and audit test as needed.
4. Tests: `idx-getops-net` `node --test scripts/*.test.mjs`; `lodalite-net`
   `node --test tests/index-bridge.test.js`; Playwright smoke for docked INDEX
   at 390×844 and desktop verifying no tap interception, drawer close/focus
   restore, and route/availability updates. Do not leave temp specs.

### 2. Artwork/icons agent

Owns: `scripts/build-assets.mjs`, `assets/**`, `js/icons.js`,
`js/generated-icons.js` (or `js/local-icons.js`), `js/credits.js`,
`tests/assets.test.js`.

Deliverables:
- Repeatable local asset build using pinned `@iconify-json/lucide`,
  `@iconify-json/game-icons`, `@iconify-json/fluent-emoji` (and local
  generators). Publish only selected SVGs under `assets/icons/` and selected
  Fluent Emoji illustrations under `assets/illustrations/` (or equivalent);
  generate `js/generated-icons.js` with inline SVG strings so runtime makes no
  external asset requests.
- Update `js/icons.js` to use generated icons while preserving every existing
  icon name used by the app (`gem`, `users`, `settings`, `fullscreen`,
  `fullscreenExit`, `share`, `leave`, `close`, `plus`, `invite`, `eye`,
  `chevronDown`, `chevronLeft`, `chevronRight`, `copy`, `more`) and adding
  names needed by other agents: `search`, `heart`, `star`, `filter`, `book`,
  `play`, `robot`, `user`, `shuffle`, `check`, `x`, `clock`, `sparkles`,
  `dice`, `cards`, `grid`, `puzzle`, `trophy`, `edit`, `save`, `palette`,
  `arrowLeft`, `arrowRight`, `volume`, `info`. Keep `icon(name)` API.
- `assets/ATTRIBUTION.md` records source, author, package version, artwork
  license, required notices, and modifications for every selected asset.
  `js/credits.js` exports structured credits (sources, licenses, links) for
  Settings → Credits (identity UI agent renders it).
- `tests/assets.test.js` validates generated files exist, all required icon
  names resolve to non-empty SVG, attribution covers all sources, and runtime
  icon markup has no external URLs. Run `node scripts/build-assets.mjs` and
  tests.

### 3. Avatar engine + shared identity agent

Owns: `shared/avatar.js` (may refine), `js/avatar.js`,
`js/avatar-motion.js` (or similar), `js/session.js`,
`scripts/build-avatars.mjs`, `js/vendor/dicebear-voxel.js` (generated bundle),
`tests/avatar.test.js`.

Deliverables:
- Port Play Park DiceBear wrapper using `@dicebear/core` + `@dicebear/styles`
  with **Voxel Art** and **Voxel Bot** only; local esbuild script
  `scripts/build-avatars.mjs` bundles `js/vendor/dicebear-voxel.js` (commit
  generated bundle; no runtime CDN/external requests).
- `js/avatar.js`: recipe create/clone/reroll/canonical, localStorage
  persistence (versioned seed + look recipe), `avatarSvg`, `avatarDataUrl`,
  `avatarHtml`/render helper, frame/animation helpers (idle, thinking,
  joining, win, loss; blink/look/talk frames), caching rendered variants,
  preload, reduced-motion awareness, fallback initials. Use
  `shared/avatar.js` validation and deterministic `avatarForOpponent`.
- `js/session.js`: preserve existing session IDs/nicknames; `getIdentity()`
  returns `{ sessionId, nickname, avatarRecipe }` (stable local recipe created
  on first visit); add helpers to save/regenerate recipe if useful.
- Tests: recipe validation/round-trip, deterministic AI recipes, persistence,
  SVG rendering non-empty for both styles, animation frames differ, no
  external URLs, fallback behavior. Run `node scripts/build-avatars.mjs` and
  `node --test tests/avatar.test.js`.

### 4. Backend / Wire agent

Owns: `wire/src/index.js`, `wire/src/lobby.js`, `wire/src/table.js`,
`wire/src/euchre-table.js`, `wire/src/util.js`, `wire/test/*.js`,
`js/wire-manager.js`, `js/wire.js`, `shared/protocol.js` (only if strictly
needed; avoid breaking exports).

Deliverables:
1. **Avatar relay**: parse `avatar` query param with `parseAvatarRecipe` from
   `shared/avatar.js`; attach validated `avatarRecipe` to lobby players, table
   seats, spectators, and invites; copy through `cloneSeats`/`normalizeSummary`
   and all broadcasts (`lobbyState`, `tableState`, invite payloads). Invalid or
   missing recipes are ignored (null); AI seats keep existing emoji `avatar`
   and may include deterministic `avatarRecipe` via `avatarForOpponent` if
   helpful. Tests: two clients + spectator see same human recipe; invalid
   recipe ignored; existing tests pass.
2. **Single summary feed**: add Worker HTTP endpoint `/api/summary` returning
   `{ ok:true, summaries: { [gameId]: summary } }` for all `GAME_IDS` by calling
   each LobbyDO internal `/internal/summary` (add route in LobbyDO returning
   `{ok:true, summary}` from `computeView`). Keep existing `/ws/lobby?hub=1`
   endpoint working for compatibility/tests. Replace client
   `WireManager.startHubObservers` with one summary feed (single HTTP polling
   request, e.g. every 8–10s plus immediate/visibility/online refresh, with
   backoff/reconnect status and metrics). No per-game hub sockets. Keep
   `getSummary`, `getObserverStatus`, `onHubUpdate`, `onStatusChange` APIs;
   dispatch `window` CustomEvent `lodalite:summary` with `{game, summary}` on
   updates. Active lobby/table still use detailed sockets. Add wire tests for
   `/api/summary` and client metrics/connection behavior; run
   `npm --prefix wire test`.

### 5. Identity UI agent

Owns: `js/shell.js`, `js/settings.js`, `js/app.js`, `js/avatar-ui.js` (new),
`js/records.js` (new), `js/views/lobby.js`, `js/views/table.js`,
`js/views/euchre.js`, `css/sprint-identity.css`, `css/app.css` (only if
needed).

Deliverables:
- HUD identity button shows human Voxel Art portrait (from `js/avatar.js` /
  `ctx.getIdentity().avatarRecipe`), preserving name/aria. Identity popover
  includes avatar preview + **Edit avatar**; Settings drawer includes avatar
  preview/edit + **Credits** section from `js/credits.js` (license links).
- Profile overlay: hair/top, outfit, glasses, beard, colors, randomize,
  preview, save, cancel. Save persists recipe via avatar module and refreshes
  HUD/lobby; cancel discards. Use existing modal/drawer UI; focus management.
- Show same portrait in lobby players list, table seats, participants drawer,
  results modal, invites/context menus; use server-provided `avatarRecipe` for
  peers/spectators, local recipe for self, initials fallback. AI opponents use
  deterministic Voxel Bot portraits with Easy/Regular/Pro accent colors and
  explicit AI/difficulty labels; add short play-style description and local
  head-to-head record (`js/records.js`) in lobby AI rows where results can be
  attributed to one opponent (record results in table/euchre results).
- Pass `avatar` recipe in `connectLobby`/`connectTable`; keep existing
  reconnect/identity behavior.
- Motion: restrained idle/thinking/joining/win/loss avatar reactions on
  visible portraits only; cache variants; respect `data-reduce-motion`; keep
  active cards/pieces/turn indicators clear.
- Add **Rules** action in lobby/table action bars using
  `openRules(ctx, gameId)` from `js/rules.js` (catalog agent).
- Lobby table cards: show miniature preview using `miniBoardSvg` + public
  table summary metadata (seats/status/spectator count; no private state).
- Support lobby `?intent=quick|create|solo` once after connection (for INDEX
  confirmation actions), then clear the query param.
- Run existing e2e shell/routing and responsive tests; add identity tests if
  practical.

### 6. Catalog / home / rules agent

Owns: `shared/catalog.js` (refine), `shared/guides/**` (copy guide data from
`../idx-getops-net/experiences/lodalite-guides/*.js`), `js/rules.js`,
`js/views/home.js`, `css/sprint-discovery.css`, `tests/catalog.test.js`,
`tests/e2e/discovery.spec.js` (new).

Deliverables:
- Finalize `shared/catalog.js` for all 38 games: stable id, title, aliases,
  family (board/cards/puzzles/dice/words), artwork source (existing gameArt),
  seat count, supported modes, rules link. Verify against `shared/protocol.js`
  and `shared/opponents.js`; distinguish local AI seats from joinable online
  human seats. Ensure aliases include Chinese Chess, Four in a Row, Othello,
  Connect Four, Yahtzee, Scrabble, Boggle, etc.
- Copy the four guide data files into `shared/guides/` (or `js/guides/`) and
  create `js/rules.js` exporting `openRules(ctx, gameId)` that opens a modal
  with Rules / Controls / Advice from the shared guide data (safe fallback if
  missing). Keep guide data in sync with idx repo (test can compare if sibling
  exists).
- Home view: search input + compact filters All/Favorites/Board/Cards/Puzzles/
  Dice/Words; favorites toggle persisted locally; recent games and open tables
  with open seats surfaced; persist filter/favorites/recent locally and
  restore scroll position when returning from a lobby; alias search; capability
  labels Solo/AI/Online/Watch with accessible labels; fix singular counts
  (“1 Player”, “1 Open table”) and simplify small-screen stats; keep large
  recognizable board art + game-specific accent + title/activity line; keep
  existing selectors `.game-tile`, `[data-count="players"]`,
  `[data-count="open"]`, 38 tiles/76 counts so existing e2e tests pass.
- Add tests: catalog covers all 38 IDs, aliases unique/non-empty, families
  valid, guides present, rules modal renders; Playwright discovery smoke for
  search/filter/favorites/recent/scroll restore and responsive layouts.
- Do not edit lobby/table/shell/HTML/index-bridge/wire.

### 7. QA / release agent (after integration)

Read-only audit + `docs/sprint-release-report.md` and optional dedicated test
file. Verify all sprint.md release checks: every catalog entry artwork/modes/
rules/launch/return; pilot games at 320×568, 390×844, 844×390, 768×1024,
1366×768; rotation/touch/keyboard/reduced motion/internal scrolling; two
browsers + spectator for shared portraits, invitations, reconnects, seat
changes, hidden info; solo privacy; avatar persistence/cancel; AI identities
across reloads/rematches; no external avatar requests; asset build; before/
after payload and connection counts; screenshots/test matrix; mark untested
paths explicitly.

## Shared interfaces / coordination

- `js/avatar.js` exports (avatar engine): `getLocalRecipe`, `saveLocalRecipe`,
  `createRecipe`, `rerollRecipe`, `avatarSvg`, `avatarDataUrl`, `avatarHtml`,
  `avatarFrame`, `avatarMotionClass`, `initAvatar`, `AVATAR_CHANGE_EVENT`
  (window event when saved). Identity UI may use these; coordinate exact names
  in code (read the file once it exists).
- `js/credits.js` exports `CREDITS` array/object for Settings → Credits.
- `js/rules.js` exports `openRules(ctx, gameId)`.
- `js/index-bridge.js` exports/attaches `window.lodaliteIndex` with
  `getContext`, `getCatalog`, `getAvailability`, `openGame`.
- WireManager dispatches `lodalite:summary` on window; index-bridge listens.
- Lobby/table connect params include `avatar` JSON string; Wire stores/relays
  `avatarRecipe` on players/seats/spectators/invites.
- All agents: run `node --check` on changed JS, relevant unit tests, and avoid
  leaving temp files. Report files, tests, caveats.
