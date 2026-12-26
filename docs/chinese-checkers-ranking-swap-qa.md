# Chinese Checkers ranking/swap + home alphabetical — QA report

- **Audit date:** 2026-12-25 (follow-up re-verification after product/test fixes)
- **Repository:** `/Users/jarad/git/lodalite-net` (working tree on `954ac58` + uncommitted changes, cache-bust `20261226d`)
- **QA-owned artifact:** `docs/chinese-checkers-ranking-swap-qa.md` (this report). No product or test files were modified, committed, or pushed.
- **Logs:** `/tmp/qa2-root-tests.log`, `/tmp/qa2-games.log`, `/tmp/qa2-ai.log`, `/tmp/qa2-wire.log`, `/tmp/qa2-idx.log`, `/tmp/qa2-build1.log`, `/tmp/qa2-build2.log`, `/tmp/qa2-sweep.log`, `/tmp/qa2-e2e.log` (initial audit logs remain under `/tmp/qa-*.log`)

## Release recommendation: **PASS — ready to release**

The two blocking issues from the initial audit are resolved and re-verified:

1. **Resolved — 4P FFA AI continuation deadlock:** the swap rule is now broadened (any opposing blocker in the destination triangle is swappable once the player has at least one own peg there) and the AI trap penalty was removed. All previously stuck seeds and a 96-game seeded sweep across 8 local-AI level combinations now finish with full placements `1..4`.
2. **Resolved — Playwright home-tile regression:** `tests/e2e/spa.spec.js` now expects the alphabetical last tile `yacht`; the full 54-test Playwright suite passes.

All other verified areas remain green: win registration/placements, classic 2P behavior, swap engine/renderer/AI behavior, ranking display and table results modal, home alphabetical listing (unfiltered, filtered, searched), guide sync, idx tests, deterministic build, and `20261226d` cache busting.

---

## 1. Automated test counts (final re-verification)

| Suite | Command | Result |
| --- | --- | --- |
| Root unit tests | `node --test tests/*.test.js` | **PASS — 48 passed, 0 failed** |
| Game engines | `npm run test:games` | **PASS — 899 passed, 0 failed** |
| AI | `npm run test:ai` | **PASS — 434 passed, 0 failed** (18.8 s; run alone, not concurrent with Playwright) |
| Wire worker | `npm --prefix wire test` | **PASS — 46 passed, 0 failed** |
| idx guides/tests | `cd ../idx-getops-net && node --test scripts/*.test.mjs` | **PASS — 94 passed, 0 failed** |
| Build determinism | `npm run build` twice | **PASS** — status and diffstat identical between runs; no generated-file diffs; word list unchanged (`js/games/word-duel-words.js` 898,489 bytes) |
| Full browser suite | `npx playwright test` | **PASS — 54 passed, 0 failed** (9.2 min, 1 worker) |

### Full Playwright breakdown (54 tests)

| Spec | Passed |
| --- | ---: |
| `tests/e2e/chinese-checkers-scenarios.spec.js` | 4 |
| `tests/e2e/chinese-checkers.spec.js` | 6 (incl. new swap e2e) |
| `tests/e2e/discovery.spec.js` | 4 (incl. new alphabetical e2e) |
| `tests/e2e/expansion.spec.js` | 6 |
| `tests/e2e/identity.spec.js` | 3 |
| `tests/e2e/release.spec.js` | 14 |
| `tests/e2e/sound.spec.js` | 1 |
| `tests/e2e/spa.spec.js` | 9 (incl. fixed INDEX/yacht test and following Euchre dock test) |
| `tests/e2e/sprint.spec.js` | 5 |
| `tests/e2e/word-duel-draft.spec.js` | 2 |
| **Total** | **54 passed, 0 failed** |

---

## 2. Scope verification

### 1. Win registration + placements — **PASS**

- **PASS.** `applyMove` registers 1st place immediately in `placements`/`standings`, sets `winner`, `winningSeats`, `winnerTeam`, `winnerLabel`, and continues play among remaining seats/teams until the last place is assigned.
- **PASS.** 4P FFA controlled sequence: seat 0 wins → status `playing`, turn 1, `placements [1,null,null,null]`; seat 1 wins → place 2; seat 2 wins → game finishes and seat 3 is auto-assigned 4th.
- **PASS.** 2P classic preserved: first finisher ends the game and auto-places the opponent 2nd (`placements [1,2]` / `[2,1]`, two standings). Classic 2P tests remain green.
- **PASS.** Finished seats are skipped in turn rotation; team members individually home early are skipped while the team is incomplete; a team places both/all members when the last member is home; last remaining group is auto-placed and ends the game.
- **PASS.** `.cc-status-main`, place tags, card `is-placed`/`is-winner`, and standings render correctly for ongoing and finished multi-seat games.

### 2. Swap rule (broadened) — **PASS**

- **PASS.** New rule in `js/games/chinese-checkers.js` (`swapInfo`): once a player has `>=1` own peg in the destination triangle, `legalMoves` offers `{from,to,type:'swap'}` for any opposing blocker there with an outside own peg.
- **PASS.** `applyMove` swaps the pegs, exposes the evicted opponent peg outside, records `lastMove.type='swap'` with path `[from,to]` and `jumps:0`, describes it as `Swap hole X with hole Y`, and can win/register placements.
- **PASS.** Guardrails confirmed: no swaps at classic start / with 0 own pegs in target (even with a full opponent triangle); teammate pegs in target are not swappable and malformed swaps are rejected; partial targets with own pegs + opponent blockers offer swaps.
- **PASS.** Renderer highlights swap destinations (`is-dest` + `is-swap-dest`, “legal swap destination” aria-label), clicking submits the exact move, and last-move meta shows `Last move: Swap`; new swap e2e test passed.
- **PASS.** AI `regular`/`pro` take immediate winning swaps and return exact legal moves; `easy` returns exact legal moves on swap states without throwing. Updated game/AI swap tests passed.

### 3. Bug scenario — 4P FFA vs 3 AIs — **PASS**

- **PASS — deadlock regression seeds:** all previously stuck seeds finish with full standings `1..4` and no premature end after first placement:
  - `regular/easy/regular/pro`, seed 1 → finished in 135 plies, placements `[1,4,3,2]`, standings `1 Teal, 2 Violet, 3 Rose, 4 Gold`.
  - `regular/regular/regular/regular`, seed 11 → finished in 142 plies, placements `[4,2,3,1]`.
  - `pro/pro/pro/pro`, seed 6 → finished in 163 plies, placements `[4,2,1,3]`.
  - Prior extra stuck case `easy/pro/regular/easy`, seed 3 → finished in 207 plies, placements `[3,1,2,4]`.
- **PASS — broad seeded sweep:** 8 local-AI level combinations × seeds 1–12 = **96/96 games finished** (`ffa4`, 10 pegs, cap 2500 plies), each with first-placement status `playing`, standings length 4, placements a permutation of `1..4`, and `placements[winner] === 1`:
  - `regular/easy/regular/pro`: 12/12, 122–157 plies
  - `regular/regular/regular/regular`: 12/12, 128–163 plies
  - `pro/pro/pro/pro`: 12/12, 134–178 plies
  - `easy/pro/regular/easy`: 12/12, 151–403 plies
  - `easy/regular/pro/regular`: 12/12, 132–167 plies
  - `regular/pro/regular/pro`: 12/12, 135–174 plies
  - `pro/pro/regular/regular`: 12/12, 141–172 plies
  - `easy/easy/easy/easy`: 12/12, 326–620 plies
- **PASS — table results modal / ranking display (simulated local 4P FFA AI game):** real `table.js` path with seeded RNG and accelerated timers finished in 46 human moves (~2.8 s) with no page errors; Results modal opened automatically and displayed title `You finished 3rd`, detail `1st Rose (AI) · 2nd Violet (AI) · 3rd Teal (You) · 4th Gold (AI)`, board standings `1st Rose · 2nd Violet · 3rd Teal · 4th Gold`, per-seat place tags `[3rd, 4th, 1st, 2nd]`, and status `You finished 3rd`. (`table.js` was unchanged in the follow-up fix.)
- **Note:** 4P local AI win/loss sound and record logic still only maps seats 0/1; AI seat 2/3 winners yield `notify`/no record. Non-blocking for ranking display.

### 4. Home listing alphabetical — **PASS**

- **PASS.** `js/views/home.js` sorts `GAME_CATALOG_LIST` by title using `localeCompare(..., 'en', { sensitivity: 'base' })`.
- **PASS.** New alphabetical e2e test passed: 50 tiles, `2048` first, `Abalone` second, full order sorted, filtered board order sorted.
- **PASS.** Browser probe confirmed unfiltered (50), search `chess` (3), `card` (12), `solitaire` (4), and `board` filter (24) all keep sorted DOM order; last tile is `Yacht`, matching the fixed `spa.spec.js` expectation.

### 5. Guides synced + idx tests — **PASS**

- **PASS.** `diff -u shared/guides/strategy.js ../idx-getops-net/experiences/lodalite-guides/strategy.js` exit 0 (identical).
- **PASS.** idx tests: 94 passed, 0 failed. Strategy guide reflects the broadened swap rule and placement continuation.

### 6. Cache bust + deterministic build — **PASS**

- **PASS.** All local CSS links, import-map entries and module scripts in `index.html`, `lobby.html`, `table.html` use `v=20261226d` (876 versioned references at `20261226d`).
- **PASS.** The only non-`20261226d` version query is the unchanged external `https://idx.getops.net/idx.js?v=20261224-lodalite-2` script in all three HTML files (not a local asset).
- **PASS.** Two consecutive `npm run build` runs produced identical status/diffstat with no extra changes; word list unchanged (`898,489` bytes).

---

## 3. Defects

### Blocking defects

**None.** Both defects from the initial audit are resolved:
- AI continuation deadlock fixed (verified by regression seeds and 96-game sweep).
- Full Playwright suite fixed and passing 54/54 (`spa.spec.js` now checks `yacht`).

### Non-blocking notes / caveats

- 4P local AI win/loss sound and records only map seats 0/1 as win/loss (`js/views/table.js` `tableOutcome`/`maybeRecordResult`); AI seat 2/3 winners yield no win/loss sound or record.
- `createBoard()` legacy helper still initializes only two homes; `createState` uses the scenario-aware path and is unaffected.
- Table results modal simulation used seeded `Math.random` and accelerated timers; the assertion path is real `table.js` rendering and modal code. No dedicated automated e2e test exists for the 4P results modal yet.

## Recommendation

**PASS — ship.** All required unit/engine/AI/wire/idx suites, deterministic build, guide/cache-bust checks, deadlock regression sweep, and the full 54-test Playwright suite pass with zero failures.
