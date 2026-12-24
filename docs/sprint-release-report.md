# Lodalite discovery & identity sprint — QA release report

- **Audit date:** 2026-12-24 (final re-audit after blocker fixes)
- **Repositories:** `/Users/jarad/git/lodalite-net` (HEAD `ac0b65e` + uncommitted sprint work), `/Users/jarad/git/idx-getops-net` (HEAD `01c5673`, pushed)
- **Audit artifacts owned by QA:** `docs/sprint-release-report.md`, `tests/e2e/release.spec.js` (now 14 release checks). Product files were not modified. Nothing was committed or pushed by QA.
- **Screenshots:** `/tmp/lodalite-qa/` (`<viewport>-home.png`, `-home-index-closed.png`, `-checkers.png`, `-gem-miner.png`, `-euchre.png` for all five viewports; plus `probe-live-after-deploy.png` — real live INDEX docked successfully — and historical pre-deploy `probe-idx-home.png`).
- **Logs:** `/tmp/lodalite-qa/playwright-final2.log`, `/tmp/lodalite-qa/build-final.log`.

## Release recommendation: **PASS — ready to release**

Both prior blockers were independently verified as resolved:

1. **INDEX dock deployment (was P0) — RESOLVED.** `idx-getops-net` commit `01c5673` is live:
   - `https://idx.getops.net/idx.js?v=20261224-lodalite-2` is now 133,650 bytes with **18** `data-idx-docked` matches (previous stale bundle was 127,224 bytes with 0).
   - `https://idx.getops.net/experiences/lodalite.js?v=1?v=20261224-lodalite-2` has **5** `isDocked` matches.
   - Fresh real-browser probe without any route mock: `#idx-agent` sits inside `#idx-dock` at 34×34 in the HUD, shadow `.wrap` is 34×34, `.mascot` is 28.4×34, docked shadow CSS is present, welcome bubble remains hidden (no auto-open), and element hit-testing on home tiles resolves to the tile (not `#idx-agent`). Screenshot: `/tmp/lodalite-qa/probe-live-after-deploy.png`.
   - The full unmocked e2e run (which includes `sprint.spec.js` using the live `idx.getops.net` script) now passes all 33 tests, including the previously failing Gem Miner human duel. No stale-INDEX interception remains.
2. **Non-Euchre hidden-state redaction (was P1) — RESOLVED.** `wire/src/redact.js` adds per-recipient `redactTableState`/`redactGameState`; `TableDO.summaryFor()`, `tableStateFor()`, and `broadcastState()` in `wire/src/table.js` redact `gameState` per socket role/seat. Wire tests now **32/32 pass** including new per-game redaction tests. Browser WebSocket-frame checks in `release.spec.js` now pass as normal tests:
   - **Mastermind** (spectator): no `secret` key anywhere in `gameState`, no `seed`/`seedBase`/`rngState`; public guesses/board retained; DOM hides secret and shows spectator notice.
   - **Coup** (spectator): all four `hands` arrays contain only `null` entries preserving counts, `deck` all `null`, `exchange.cards` hidden when present, no future randomness; spectator renderer still shows 4 seats with zero page errors.
   - **Liar’s Dice** (spectator): all four `hands` arrays contain only `null` entries preserving counts, no future randomness; spectator renderer shows 4 seats with zero page errors.
   - **Battleship** (guest + spectator): host gets full fleets; guest receives own fleet cell coordinates but host ship `cells` are empty arrays; spectator receives empty `cells` for both fleets; public shots preserved; guest/spectator have no `seed`/`rngState`/`seedBase`; DOM renders with zero page errors.
   - **Euchre** server redaction remains verified (no `hands`/`kitty`/`seedBase`, `hand: null` for spectator).
   - The former `test.fail` in `release.spec.js` was removed and replaced by normal passing assertions; additional redaction tests were added for Coup, Liar’s Dice, and Battleship.

One QA-owned test assertion was also tightened during re-audit: the full Euchre match test now checks that the winning score reached the configured target (≥5) instead of expecting the literal string `5`, because a loner/win can finish at 6.

---

## 1. Build and test results

### Asset / avatar builds

`npm run build` succeeded twice in the final audit with **byte-for-byte identical output** (SHA-256 diff over `assets/**`, `js/generated-icons.js`, `js/credits.js`, `assets/ATTRIBUTION.md`, `js/vendor/dicebear-voxel.js` empty). No unexpected generated changes; git status remained the sprint-work set.

- Assets build: **41 UI icons (Lucide) + 25 emblems (Game-icons.net) + 12 illustrations (Fluent Emoji) = 78 SVGs**, plus `assets/ATTRIBUTION.md` (79 files, 452 KB).
- Avatar build: `js/vendor/dicebear-voxel.js` 299.1 KB (306,303 bytes raw / 37,393 gzip).
- `js/generated-icons.js`: 215,197 bytes raw / 39,595 gzip; zero `http` occurrences.
- Bundle source contains DiceBear schema/definition URL strings as inline metadata only; no `fetch`/XHR/Image network calls observed. Runtime monitors show **no external avatar/CDN requests**; all portrait `img src` are `data:image/svg+xml`.

### Final automated suites (all green)

| Suite | Command | Result |
| --- | --- | --- |
| Root unit tests | `node --test tests/*.test.js` | **37 passed, 0 failed** |
| Game engines | `npm run test:games` | **619 passed, 0 failed** |
| AI opponents | `npm run test:ai` | **314 passed, 0 failed** |
| Wire worker | `npm --prefix wire test` | **32 passed, 0 failed** (adds `redact.test.js` + wire redaction/tableState tests) |
| INDEX repo | `node --test scripts/*.test.mjs` (`idx-getops-net`) | **94 passed, 0 failed** |
| Full E2E (all specs incl. release, unmocked live INDEX in non-bridge specs) | `npx playwright test` | **33 passed, 0 failed** (6.6 min; 19 existing + 14 release checks) |

`tests/e2e/release.spec.js` (14 checks): catalog audit (all 38), summary feed + backoff, five-viewport pilot + INDEX dock, avatar persistence/cancel/credits/no-external, shared portraits (2 browsers + spectator), Euchre spectator redaction, solo joinability/UI privacy, Mastermind wire redaction, Coup/Liar’s Dice wire redaction, Battleship guest+spectator redaction, 2-seat AI TTT full + rematch + stability, local 4-seat AI Coup full, Euchre full configured match, Mastermind solo full + new game.

---

## 2. Catalog / discovery audit (all 38 entries)

`release.spec.js` verified for **every** catalog entry:

- Tile exists with matching title, tagline, href (`/lobby.html?game=<id>`), non-empty game-specific SVG artwork (`>100` chars), and capability chips exactly matching `capabilityLabels(entry)` with accessible labels naming the game.
- Clicking each tile launches its lobby with correct context title; Rules opens the shared guide modal with Rules/Controls/Advice and ≥3 items; Escape closes; brand button returns home with all 38 tiles present.
- Modes/seats metadata matches `shared/protocol.js` + `shared/opponents.js` (unit `tests/catalog.test.js` also verifies all entries, aliases unique/non-empty, families, guides sync).
- Search aliases (Chinese Chess, Four in a Row, Othello, Connect Four, Yahtzee, Scrabble, Boggle), all filters, favorites persistence/reload, recent games, open tables, singular/plural counts, rules from home and during play, scroll restore, reduced small-screen stats, no per-tile green dots and only the HUD connection indicator were verified (existing `discovery.spec.js` + `release.spec.js`).
- All 38 guides exist and are in sync with the sibling idx repo (`tests/catalog.test.js` compares files).

---

## 3. Game-by-game test matrix

Legend: **Cat** = artwork, modes, rules, launch/return verified; **Unit** = engine + AI unit tests pass; **Browser** = full browser game verified by an automated Playwright test in this or existing specs. “Partial” means some moves/flow verified but not a full browser game to results. “Redaction” marks games with browser WebSocket-frame checks in `release.spec.js`.

| # | Game | Family | Seats / modes | Cat | Unit | Browser gameplay / privacy paths verified |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | Tic-Tac-Toe | board | 2; AI, Online, Watch | ✅ | ✅ | **Full**: AI all difficulties + regular full/rematch/record/reload (sprint.spec + release.spec); human+spectator invite/decline/accept/observe/share/results/rematch/leave (spa.spec); shared avatars (release.spec) |
| 2 | Checkers | board | 2; AI, Online, Watch | ✅ | ✅ | **Full**: public Join mandatory capture/chain/crowning/finish (spa.spec); pilot layout all 5 viewports (release.spec); AI partial only |
| 3 | Chess | board | 2; AI, Online, Watch | ✅ | ✅ | **Full**: human checkmate + spectator (sprint.spec); AI partial + phone rotation (sprint.spec); AI-to-finish untested |
| 4 | Gem Miner | puzzles | 2; Solo, AI, Online, Watch | ✅ | ✅ | **Full**: local solo reveal/flag/restart/results/Play again/phone rotation (sprint.spec); human duel + spectator + rematch (sprint.spec now passes unmocked); pilot layout all 5 viewports (release.spec); AI partial; server-side mine redaction covered by `redact.test.js` (not browser frame-tested) |
| 5 | Xiangqi | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser (catalog/rules only) |
| 6 | Siziqi | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 7 | Solitaire | cards | 1; Solo, Watch | ✅ | ✅ | None in browser (tagline says spectators allowed; unverified; unit `redact.test.js` covers stock/tableau hiding) |
| 8 | Euchre | cards | 4; AI, Online, Watch | ✅ | ✅ | **Full**: configured target-5 match vs 3 AI incl. 4 portraits + leave (release.spec); **Redaction**: spectator redacted hands + wire assertion (release.spec); pilot layout/hit tests all 5 viewports; 2-human/2-AI + waiting-room flows in wire tests; browser 2-human Euchre untested |
| 9 | Hearts | cards | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | None in browser (full local AI untested; emoji-stage avatars noted; unit redaction covers hands/passes) |
| 10 | Gin Rummy | cards | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers hands/stock/lastMove) |
| 11 | Crazy Eights | cards | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | None in browser (unit redaction covers hands/draw pile) |
| 12 | Backgammon | dice | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 13 | Reversi | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 14 | Nine Men’s Morris | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 15 | Dots and Boxes | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 16 | Battleship | board | 2; AI, Online, Watch | ✅ | ✅ | **Redaction + guest/spectator browser test**: guest gets own fleet cells only, spectator gets empty ship cells, host full, no seeds (release.spec); no full game to results in browser |
| 17 | Liar’s Dice | dice | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | **Redaction browser test**: spectator gets null hands preserving counts, no seeds, renders 4 seats (release.spec); no full game in browser |
| 18 | Word Hunt | words | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers paths/hidden state) |
| 19 | Spades | cards | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | None in browser (unit redaction covers hands) |
| 20 | Cribbage | cards | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers hands/crib/deck pre-show) |
| 21 | Dominoes | dice | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers hands/boneyard) |
| 22 | Yacht | dice | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 23 | Gomoku | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 24 | Quarto | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 25 | Mancala | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 26 | Chinese Checkers | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 27 | Mastermind | puzzles | 1; Solo, Watch | ✅ | ✅ | **Full**: solo game to results + new game reset (release.spec); **Redaction**: spectator frames contain no secret/seed; UI hides secret/builder and join blocked (release.spec) |
| 28 | Mahjong Solitaire | puzzles | 1; Solo, Watch | ✅ | ✅ | None in browser (unit redaction covers solution hiding) |
| 29 | Go | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 30 | Ludo | board | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | None in browser |
| 31 | Pentago | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 32 | Quoridor | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 33 | Set | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers deck order) |
| 34 | Peg Solitaire | puzzles | 1; Solo, Watch | ✅ | ✅ | None in browser |
| 35 | Sudoku | puzzles | 1; Solo, Watch | ✅ | ✅ | None in browser (unit redaction covers solution hiding) |
| 36 | Hive | board | 2; AI, Online, Watch | ✅ | ✅ | None in browser |
| 37 | Word Duel | words | 2; AI, Online, Watch | ✅ | ✅ | None in browser (unit redaction covers racks/bag) |
| 38 | Coup | cards | 4; AI, Watch (local 4-seat AI) | ✅ | ✅ | **Full**: complete local 4-seat AI game to results/leave; 4 seat labels/difficulty verified; **Redaction**: spectator gets null hands/deck/exchange, renders 4 seats (release.spec) |

Roster covers every distinct execution model: **2-seat AI** (TTT), **2-seat human + spectator** (TTT/Chess/Checkers/Gem Miner/Battleship), **Euchre** (full configured AI match + spectator redaction), **local 4-seat AI** (Coup full; Heart/etc. untested in browser), **solo** (Gem Miner local + Mastermind server solo), **online invite/watch/rematch** (TTT full flow, Gem Miner duel, Euchre wire tests). **Local 4-seat human** is not an offered UI mode (only Euchre supports 4 human-capable seats); mark untested/not applicable. All 30 non-listed games have catalog/rules/engine/AI coverage but **full browser gameplay is untested**.

---

## 4. Viewport / responsive checks

For each of **320×568, 390×844, 844×390, 768×1024, 1366×768** (updated local INDEX bundle served as in existing e2e, and live INDEX verified separately):

- **Home/discovery:** no document overflow (scrollWidth/Height ≤ viewport), internal `.home-wrap` scrolling works while document stays fixed, filters/search inside viewport, bottom-right tile hit-test passes, HUD identity/dock visible.
- **Checkers (AI):** document no overflow; `#boardFrame` fully inside viewport; no internal horizontal overflow; all action-bar controls hit-test cleanly.
- **Gem Miner (solo):** document no overflow; square board inside viewport; cells ≥20 px at 320×568; HUD/action bar hit-test okay. Live INDEX deployment fix removes the previous board-cell interception.
- **Euchre (AI):** no document overflow; 5 hand cards rendered, rightmost `.euchre-hand-card` hit-test passes (not intercepted by INDEX, action bar, or HUD); Participants/Rules/Leave hit-tests pass; hand row inside viewport; Participants drawer opens and Escape closes with focus restoration to triggering control; docked INDEX mascot hit-test passes and drawer stays inside the viewport; Escape/close restores focus to host.
- **INDEX dock:** docked in HUD at 34×34 px (30×30 px on ≤380 px); drawer opens on request and is closable; no interception of rightmost card/Players/action bar/home tiles at any tested size. Live `idx.getops.net` bundle verified docked/no interception in a fresh real-browser probe and via the unmocked e2e suite.
- **Orientation/keyboard/reduced motion:** rotation layout assertions pass for pilot pages; Tab from search focuses first filter with visible focus indicator; toggling Settings → Reduce motion sets `html[data-reduce-motion]` and pins portrait `data-avatar-frame` to `default` across 8 samples (control run animated through `look-right`/`default`). Internal scrolling verified on home; lobby/tables/actions remain inside viewport.
- Screenshots saved for all 5 viewports × 5 states under `/tmp/lodalite-qa/`.

---

## 5. Identity / shared portraits audit

Verified with seeded distinct human recipes:

- **Two browsers + spectator:** lobby player lists show identical peer `data-avatar-recipe` values on host/guest; context menu header portrait matches peer; invite notification carries inviter's portrait; host's reserved seat previews the invitee portrait; after Accept, seats on host/guest/spectator show the same recipes; spectator's participants drawer lists both players plus own recipe; results portraits match on all three; spectator reload (`mode=watch`) reconnects to watch role with same portraits.
- **Avatar editing:** Save persists versioned recipe + look to `localStorage` (`lodalite.avatar.v1`), HUD recipe refreshes, persists across reload; Randomize changes preview; Cancel discards without mutating stored recipe; Settings drawer shows same avatar and Edit action.
- **AI identities:** Voxel Bot recipes deterministic from game + opponent id; stable across lobby reload, table rematch, and page reload (recipes compared byte-for-byte). Difficulty accents verified: Easy `#40c057` (green), Regular `#4c6ef5` (blue), Pro `#f59f00` (gold); labels `AI · Easy/Regular/Pro`; non-empty play-style text; local head-to-head record updates after a finished attributed game; rematch keeps same opponent name/label/recipe.
- **Motion:** visible portraits animate normal frames; reduced-motion setting pins default frame; animation loop only binds connected/visible portraits (code/unit tests).
- **No external avatar requests:** request monitor across home/profile/reload saw only `127.0.0.1`/`localhost:8787` and `idx.getops.net` (mocked local INDEX in that check); no `dicebear.com`/CDN requests; all portrait images `data:image/svg+xml`.
- **Credits:** Settings → Credits lists Lucide, Game-icons, Fluent Emoji, DiceBear styles, DiceBear core with license names (ISC, CC BY 3.0, MIT, CC0 1.0), package versions, authors, and ≥10 external license/source links (`target="_blank"`). DiceBear Voxel Art/Bot CC0 confirmed in `@dicebear/styles/LICENSE.md` and style metadata.
- **Limitations:** mid-table avatar edits do not update peer screens until reconnect; local-AI plugin renderers use emoji avatars; host reload closes the table (host-leave semantics); guest seated reconnect not exercised.

---

## 6. Hidden information / solo privacy

- **Euchre (server-redacted): ✅** Spectator sees “Spectating · hands are hidden”, no hand cards; first host seat shows shared portrait; spectator WebSocket frames contain no `hands`, `kitty`, `seedBase`, and `hand` is `null`; wire tests also assert redaction.
- **Solo joinability + UI privacy: ✅** Mastermind solo table has no Join action; direct `mode=join` renders no seat/take-seat/builder and `#tableSeat1` hidden; observer lobby sees table as Watch-only; UI secret card stays hidden, no builder/controls for spectator, DOM contains no color names of the secret.
- **Solo/non-Euchre wire privacy: ✅ RESOLVED** — spectator/guest `tableState` frames are now redacted per recipient. Browser frame tests confirm Mastermind has no secret/randomness, Coup hides all hands/deck/exchange, Liar’s Dice hides all hands, and Battleship hides host fleet cells from guest and both fleets from spectator while preserving public shots/state. Wire unit tests cover Word Duel, Gin Rummy, Cribbage, Dominoes, Gem Miner, Solitaire, Sudoku, Mahjong, Set, Hearts, Spades, Crazy Eights, and public-game randomness stripping.
- **Gem Miner local solo:** no server table, absent from lobby listing, no Share/Participants actions, private board (sprint.spec passes).
- **Local 4-seat AI (Coup):** complete game verified; spectator wire redaction and 4-seat UI rendering verified.

---

## 7. Summary feed / metrics / connection counts

- **Before (sprint baseline):** 38 per-game hub WebSocket connections + 1 active lobby/table socket.
- **After (measured):**
  - Home: **0 WebSockets**, **1** HTTP `GET /api/summary` on load, repeating once per ~9–10 s (one feed for all 38 games). No `/ws/lobby?hub=1` sockets.
  - Lobby: **1** detailed WebSocket (`/ws/lobby?game=<game>&session=...`) + **1** summary HTTP poll = 2 connections/requests.
  - Table: **1** detailed table WebSocket + summary feed continues in background (wire tests cover table too).
- `GET /api/summary` returns `{ok:true, summaries:{...}}` with all 38 game ids and only `{game,players,available,openTables,totalTables,playingTables}`; no `gameState`/hands/secrets. Lobby computed summaries strip game state via `normalizeSummary`.
- `WireManager` exposes `getSummaryMetrics()`/`getSummaryFeedMetrics()` (`requests`, `successes`, `failures`, `consecutiveFailures`, `lastLatencyMs`, `lastError`, `status`, trigger counts); unit tests cover metrics and status transitions.
- **Reconnect/backoff verified:** with `/api/summary` returning 503, retries occurred at ~1 s then ~2 s (and ≥4 s next), indicator moved to offline/reconnecting; clearing the failure recovered to `online` and normal 9 s polling. Lobby reconnect/overlay behavior covered by existing spa test; table interruption overlay exists and offers Retry/Back to lobby.

---

## 8. Asset build / credits / payload

- **Determinism:** two consecutive `npm run build` runs in the final audit produced identical SHA-256 hashes for all 83 generated/published files.
- **Published assets:** only selected SVGs under `assets/icons/ui` (41), `assets/icons/emblems` (25), `assets/illustrations` (12), plus `assets/ATTRIBUTION.md`; no stale/unselected SVGs. Generators live in `scripts/build-assets.mjs`, `scripts/build-avatars.mjs`. `assets/icons` + `assets/illustrations` = 452 KB total.
- **Attribution:** covers Lucide 1.2.169 (ISC), Game-icons 1.2.4 (CC BY 3.0), Fluent Emoji 1.2.7 (MIT), DiceBear styles 10.6.0 (CC0 1.0, Voxel Art and Voxel Bot individually verified), DiceBear core 10.7.0 (MIT), including source, author, version, license, notices, modifications, and file lists. `js/credits.js` derives Settings → Credits links.
- **Runtime payload (self-hosted HTML/CSS/JS/shared):**

| Scope | Files | Raw bytes | Gzip bytes |
| --- | ---: | ---: | ---: |
| Before (git HEAD) | 204 | 2,829,942 | 756,185 |
| After (working tree) | 216 | 3,507,268 | 863,928 |
| Published after incl. `assets/**` | 294 | 3,699,046 | 918,740 |

Browser home load (local static server, no compression): 207 requests, 3,480,595 encoded bytes; largest new items `dicebear-voxel.js` 306,303 B and `generated-icons.js` 215,197 B. All 38 game engines/AI/renderers/guides are fetched eagerly on home (pre-existing import graph; growth is from new assets/modules).

---

## 9. Remaining non-blocking notes / risks

- **P2 — local 4-seat AI screens still use legacy emoji avatars in the game stage.** Heart/Crazy Eights/Spades/Liar’s Dice renderers render emoji glyphs (`js/renderers/*.js`); Coup renders no portraits at all. Voxel Bot portraits, difficulty accents, records and play-style descriptions appear in lobby AI rows and in server-seat games (2-seat / Euchre), but not in the local-AI table stage.
- **P3 — mid-table avatar edits do not live-propagate to peers.** `js/views/table.js` `refreshIdentity()` only re-renders locally; saving an avatar while seated updates the local HUD immediately but peers/spectators retain the old recipe until the edited player reconnects/reloads. (Lobby edits do reconnect and propagate.)
- **P3 — small touch targets.** At 390×844: HUD settings/identity 34 px high, home filter chips 28 px high, tile favorite/rules 32×32, search 40 px. All meet WCAG 2.5.8 (24 px minimum) and hit-testing passes, but are below the 44 px mobile guideline.
- **P3 — home payload grows and remains unsplit.** +677 KB raw / +108 KB gzip over baseline; all 38 game modules/renderers/AI/guides plus DiceBear bundle and generated icons load eagerly on home.
- **P3 — license attribution note for Game-icons.net.** `assets/ATTRIBUTION.md` credits the GameIcons collective because `@iconify-json/game-icons@1.2.4` ships no per-icon author metadata. CC BY 3.0 nominally requires author attribution; verify whether collective attribution is acceptable for your compliance posture.
- **P3 — edge cache consistency for `idx.getops.net`.** During re-audit, one request for the old `experiences/lodalite.js?v=1&v=...` query briefly returned a cached pre-dock copy while the cache-busted request and the browser's actual `?v=1?v=...` fetch returned the updated `isDocked` version. Post-deploy, verify CDN cache is fully warm/invalidated for all query variants.
- **P3 — test coverage gaps:** host reload closes a table by design (`webSocketClose` closes host tables), so host reconnect is not supported; guest seated reconnect was not exercised (only spectator reload, lobby refresh reconnect, and the connection-interruption overlay). Browser gameplay for 30 of 38 games was not played to completion (engine/AI unit tests cover them); redaction is browser-frame-tested for Mastermind, Coup, Liar’s Dice, Battleship, and Euchre, and unit-tested for the other hidden-info games.

---

## 10. Screenshots

All under `/tmp/lodalite-qa/`:

- `320x568-{home,home-index-closed,checkers,gem-miner,euchre}.png`
- `390x844-{home,home-index-closed,checkers,gem-miner,euchre}.png`
- `844x390-{home,home-index-closed,checkers,gem-miner,euchre}.png`
- `768x1024-{home,home-index-closed,checkers,gem-miner,euchre}.png`
- `1366x768-{home,home-index-closed,checkers,gem-miner,euchre}.png`
- `probe-live-after-deploy.png` — real live INDEX bundle docked correctly in HUD after `01c5673` deploy
- `probe-idx-home.png` — historical pre-deploy evidence (no longer reproduces)

---

## 11. Release checklist summary

| sprint.md release check | Result |
| --- | --- |
| Every catalog entry artwork, modes, rules, launch, return | ✅ Pass (all 38 automated) |
| Complete game per distinct execution model | ✅ 2-seat AI, Euchre, local 4-seat AI (Coup), solo (Mastermind/Gem Miner), 2-seat human+spectator covered; other 30 games engine/AI/test-only (see matrix) |
| Pilot games at all 5 viewports; rotation, touch, keyboard focus, reduced motion, internal scrolling | ✅ Pass with updated local + live INDEX |
| Two browsers + spectator: shared portraits, invitations, reconnects, seat changes, hidden info | ✅ Portraits/invite/spectator reload/results; ✅ hidden info redacted on wire for Euchre + non-Euchre tested rows |
| Solo play stays private | ✅ Not joinable, public-only UI/DOM, and server redacts solo secret/state on wire |
| Avatar edits persist, Cancel discards, AI identities survive reloads/rematches, no external avatar requests | ✅ Pass |
| Repository checks + clean asset build | ✅ All unit/wire/idx/engine suites pass; asset build deterministic; full e2e 33/33 pass |
| Before/after payload and connection counts, screenshots, credits, remaining issues | ✅ Documented above |

**Bottom line:** both release blockers are fixed and independently verified; all automated checks are green and the release is recommended.
