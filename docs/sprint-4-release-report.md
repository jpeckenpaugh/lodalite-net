# Lodalite 12-game expansion (Sprint 4) — QA release report (final PASS)

- **Audit date:** 2026-12-24 (final re-audit after QA defect fixes)
- **Repositories:** `/Users/jarad/git/lodalite-net` (HEAD `38d5bc1` + uncommitted sprint work), read-only sibling `/Users/jarad/git/idx-getops-net` (HEAD `01c5673` + uncommitted 50-game expansion changes)
- **QA-owned artifacts:** `docs/sprint-4-release-report.md`, `tests/e2e/expansion.spec.js` (6 tests, includes the 390×844 action-bar overlap assertion). No product files were edited by QA. Nothing was committed or pushed.
- **Screenshots (refreshed in final run):** `/tmp/lodalite-expansion-qa/` — 24 PNGs: `<game>-390x844.png` and `<game>-1366x768.png` for all 12 new games.
- **Final logs:** `/tmp/lodalite-playwright-final-full-2.log`, `/tmp/lodalite-ai-tests-3.log`, `/tmp/lodalite-ai-tests-4.log`, `/tmp/lodalite-root-tests-2.log`, `/tmp/lodalite-games-tests-2.log`, `/tmp/lodalite-wire-tests-2.log`, `/tmp/lodalite-idx-tests-2.log`, `/tmp/lodalite-build3.log`, `/tmp/lodalite-build4.log`.

## Final verdict: **PASS — 40/40 Playwright tests green; all automated suites and deterministic build pass**

Full `npx playwright test` (all 40 tests: existing 34 + new 6) now ends **40 passed, 0 failed, 0 skipped** in 7.7 minutes. All prior QA defects are resolved, including the 390×844 five-button action-bar overlap: at ≤430px, icon-bearing action buttons now hide their text labels while keeping `aria-label`/`title` and ≥38px tap width (`js/shell.js` + `css/sprint-identity.css`). The new QA overlap assertion in `tests/e2e/expansion.spec.js:931` passes for all 12 new games at both 390×844 and 1366×768. Refreshed 390px screenshots show clean icon-only bottom bars (Leave, New game, Share, Rules, Players) with no overlap.

---

## 1. Final automated test results (exact)

| Suite | Command | Result |
| --- | --- | --- |
| Root unit/integration | `node --test tests/*.test.js` | **41 passed, 0 failed** |
| Game engines/renderers/guides | `npm run test:games` | **881 passed, 0 failed** |
| AI opponents (run 1) | `npm run test:ai` | **429 passed, 0 failed** (12.6s) |
| AI opponents (run 2) | `npm run test:ai` | **429 passed, 0 failed** (12.8s) |
| Wire worker | `npm --prefix wire test` | **44 passed, 0 failed** |
| INDEX sibling | `cd ../idx-getops-net && node --test scripts/*.test.mjs` | **94 passed, 0 failed** |
| Deterministic build | `npm run build` ×2 | **Pass** — SHA-256 diff over `assets/**`, `js/generated-icons.js`, `js/credits.js`, `js/vendor/dicebear-voxel.js` empty before/after both builds |
| Full Playwright (all 40 tests) | `npx playwright test` | **40 passed, 0 failed, 0 skipped** — 7.7 min |

### QA defects — all resolved

| Prior QA defect | Status | Evidence |
| --- | --- | --- |
| 1. `discovery.spec.js:541` words count 2 → 3 | **Resolved** | Count updated to 3; `discovery.spec.js` 3/3 pass |
| 2. `release.spec.js` / `spa.spec.js` `IDX_FILES` missing expansion guides | **Resolved** | Both maps include `expansion.js` + 12 `expansion-*.js`; pilot viewports (35.4s), spa INDEX dock (5.7s), Euchre phone taps (1.3s) all pass |
| 3. 390×844 action-bar overlap (`Players`/`Rules`) | **Resolved** | Breakpoint 430px + icon-button labels hidden at ≤430px while keeping aria-label/title and ≥38px width; overlap assertion passes for all 12 games; refreshed 390px screenshots clean |
| 4. Flaky AI tests (2048 latency, chess easy promotion) | **Resolved** | `npm run test:ai` passed **429/429 twice** consecutively; 2048 threshold 400ms; chess easy no longer assumes promotion, regular/pro still assert queen |
| 5. spa INDEX dock test last tile + optional-chain poll | **Resolved** | Last tile updated to `spelling-bee`, catalog length 50, optional-chain `getContext` polls; passes |

Previously failing existing Playwright tests now all pass:
- `tests/e2e/discovery.spec.js:430` compact grid (words filter 3) — **pass**
- `tests/e2e/release.spec.js:375` pilot games/discovery all five viewports with docked INDEX — **pass**
- `tests/e2e/spa.spec.js:955` INDEX docks/opens/closes — **pass**
- `tests/e2e/spa.spec.js:1101` docked INDEX does not intercept Euchre taps — **pass**

---

## 2. Catalog / 50-game / home audit

- **Catalog:** `GAME_CATALOG_LIST` and `GAME_IDS` both have **50** entries; root tests verify unique `gameArt` and `miniBoardSvg` for all 50, valid aliases/families/modes, accessible capability labels.
- **Guides:** **50/50** have `rules.available = true`; all 12 `shared/guides/expansion-<id>.js` are byte-identical to sibling `idx-getops-net/experiences/lodalite-guides/expansion-<id>.js`.
- **New game metadata verified:**

| Game | Family | Seats | Human/joinable/AI | Capabilities | Guide family/mode |
| --- | --- | ---: | --- | --- | --- |
| hex | board | 2 | 2 / 2 / 1 | AI, Online, Watch | Strategy / two-seat |
| onitama | board | 2 | 2 / 2 / 1 | AI, Online, Watch | Strategy / two-seat |
| abalone | board | 2 | 2 / 2 / 1 | AI, Online, Watch | Strategy / two-seat |
| blokus | board | 2 | 2 / 2 / 1 | AI, Online, Watch | Strategy / two-seat |
| tsuro | board | 2 | 2 / 2 / 1 | AI, Online, Watch | Strategy / two-seat |
| love-letter | cards | 4 | 1 / 0 / 3 | AI, Watch | Cards & Dice / local-four |
| skull | cards | 4 | 1 / 0 / 3 | AI, Watch | Cards & Dice / local-four |
| farkle | dice | 2 | 2 / 2 / 1 | AI, Online, Watch | Cards & Dice / two-seat |
| freecell | cards | 1 | 1 / 0 / 0 | Solo, Watch | Cards & Dice / solo |
| 2048 | puzzles | 1 | 1 / 0 / 0 | Solo, Watch | Solo / solo |
| kenken | puzzles | 1 | 1 / 0 / 0 | Solo, Watch | Solo / solo |
| spelling-bee | words | 1 | 1 / 0 / 0 | Solo, Watch | Word & Hidden / solo |

- **Home:** 50 tiles / 100 `[data-count]` elements / 7 filters; no per-tile status dots; all 12 new aliases resolve uniquely to the correct tile; expected families confirmed; social panel shows players/tables correctly; compact grid passes at 320×568, 390×844, 844×390, 768×1024, 1366×768 (2/2/3/3/6 columns, internal scroll, no clipping/overflow, words filter = 3).
- **CSS scoping:** all 12 new `css/games/<id>.css` top-level rules remain scoped under `.game-<id>`.
- **Catalog launch/rules audit:** `release.spec.js` catalog audit passes all 50 entries; all 12 new lobby launch actions verified.

---

## 3. New-game matrix (all 12)

“Unit” = engine/AI test files included in the green `test:games` (881) / `test:ai` (429) runs; counts are `test(` blocks. “Browser” = Playwright evidence in `tests/e2e/expansion.spec.js`. All 12 pass 390×844 and 1366×768 document/boardFrame fit checks and the 390px action-bar non-overlap check with refreshed screenshots.

| # | Game | Mode / launch verified | Key interaction verified | Unit tests (engine / AI) | Browser tests / viewport |
| ---: | --- | --- | --- | --- | --- |
| 1 | Hex | 2-seat · lobby **Quick Play** → AI table | Tap legal hex cell → own stone placed, AI replies; **full game completed** | 18 / 8 | Launch + interaction; **full game**; 390/1366 fit; 390 bar clean |
| 2 | Onitama | 2-seat · **Quick Play** | Select card → selectable piece → destination; Move 1 then AI Move 2 | 21 / 8 | Launch + interaction; 390/1366 fit; 390 bar clean |
| 3 | Abalone | 2-seat · **Quick Play** | Select own marble/group → direction/destination; AI round-trip | 19 / 10 | Launch + interaction; 390/1366 fit; 390 bar clean |
| 4 | Blokus | 2-seat · **Quick Play** | Select `I1` → anchor preview → Place; AI round-trip | 19 / 10 | Launch + interaction; 390/1366 fit; 390 bar clean |
| 5 | Tsuro | 2-seat · **Quick Play** | Select tile → target cell placed; AI round-trip | 19 / 9 | Launch + interaction; **spectator frame+DOM redaction**; 390/1366 fit; 390 bar clean |
| 6 | Love Letter | local-four · **Play vs AI** | Play card → target (→ guess if Guard); AI moves; 4 seats | 24 / 6 | Launch + interaction; **spectator frame+DOM redaction**; 390/1366 fit; 390 bar clean |
| 7 | Skull | local-four · **Play vs AI** | Place coaster → AI turns → controls return | 28 / 10 | Launch + interaction; **full match completed**; **spectator frame+DOM redaction**; 390/1366 fit; 390 bar clean |
| 8 | Farkle | 2-seat · **Quick Play** | Roll → choose/bank → AI round-trip | 19 / 8 | Launch + interaction; 390/1366 fit; 390 bar clean |
| 9 | FreeCell | solo · **Play** | Select legal card → destination → move counter increments | 23 / 14 | Launch + interaction; 390/1366 fit; 390 bar clean |
| 10 | 2048 | solo · **Play** | Arrow slide/merge; board updates | 26 / 8 | Launch + interaction; **full game completed**; 390/1366 fit; 390 bar clean |
| 11 | KenKen | solo · **Play** | Cell → number pad legal value | 21 / 12 | Launch + interaction; **full puzzle solved** (host solution frames) → solved banner; **spectator frame+DOM redaction**; 390/1366 fit; 390 bar clean |
| 12 | Spelling Bee | solo · **Play** | Type/submit legal dictionary word → found chip | 25 / 12 | Launch + interaction; **full puzzle ended** via End puzzle (`giveUp`); 390/1366 fit; 390 bar clean |

**Execution models completed in browser:** two-seat AI (Hex full), local-four AI (Skull full), solo puzzles (KenKen solved, Spelling Bee ended, 2048 full). Existing release tests also cover 2-seat TTT, local-four Coup, Euchre, Mastermind.

---

## 4. Hidden information / redaction audit

- **Wire unit tests:** 44/44 pass, including spectator `tableState` redaction for love-letter, skull, tsuro, kenken.
- **Browser WebSocket frames + spectator DOM** (all pass):
  - **Love Letter:** spectator hands/deck all `null`, `removed: null`, `peeks: []`, no seed/rngState; public tokens/discard/round retained; DOM 4 seats, zero face-up hand cards, backs visible.
  - **Skull:** spectator hands/stacks all `null`, public scores/phase/target retained, no seeds; DOM 4 seats, zero face-up coaster faces, backs visible.
  - **Tsuro:** spectator hands/deck all `null`, public board/pawns retained, no seeds; DOM zero hand tiles, two hidden-hand groups.
  - **KenKen:** `solution` absent, public board/cages/size/difficulty retained, no seeds; DOM grid visible, no number pad, spectator note visible.
- Host retains full state as expected; Farkle dice public by design; Hex/Onitama/Abalone/Blokus/FreeCell have no hidden state.
- **Not browser-tested:** guest/2-human frame redaction for new two-seat hidden games and Love Letter Priest peek reveal in a real browser flow (wire unit tests cover guest/spectator + peeks).

---

## 5. Caveats and untested paths

### Caveats

- Sibling `idx-getops-net` still has uncommitted 50-game changes (`experiences/lodalite.js` `TOTAL_GAMES = 50`, `expansion.js`, 12 expansion guides). Local e2e tests mock `idx.getops.net` from that checkout; re-verify live INDEX once those changes are committed/deployed. No commit/push performed by QA.
- 390px tables now use icon-only action buttons for actions with icons (labels remain available via `aria-label`/`title`; tap targets ≥38px). This is intentional and verified by screenshots and overlap assertion.

### Untested / partially tested paths

- Full browser games not played to completion for Onitama, Abalone, Blokus, Tsuro, Love Letter, Farkle, FreeCell (smoke legal interaction + AI/state response only; engine/AI suites cover full games/termination).
- Full local-four Love Letter match in browser untested (Skull full match covers local-four model).
- New two-seat games browser-tested via Quick Play vs Regular AI only; easy/pro browser flows and 2-human online/invite/rematch for new games untested (unit AI tests cover all levels).
- Hidden-info browser frames tested spectator only; guest path covered by wire unit tests.
- New-game layouts at 320×568, 844×390, 768×1024, 1024×768, 1920×1080 not screenshot-verified in this audit (home grid verified at all five requested sizes; new games verified at 390×844 and 1366×768).
- Love Letter private Priest peek display in a real browser flow untested; state/redaction unit tests cover it.
- FreeCell full deal/stuck state not reached in browser; KenKen/2048/Spelling Bee full finish paths were exercised.
