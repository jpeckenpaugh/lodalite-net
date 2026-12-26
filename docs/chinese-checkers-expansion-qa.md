# Chinese Checkers expanded scenarios — QA report

- **Audit date:** 2026-12-25
- **Repository:** `/Users/jarad/git/lodalite-net` (HEAD `b4e60fa` + uncommitted sprint work)
- **QA-owned artifact:** `docs/chinese-checkers-expansion-qa.md` (this report). No product or test files were modified, committed, or pushed.
- **Logs:** `/tmp/qa-root-tests.log`, `/tmp/qa-games.log`, `/tmp/qa-ai.log`, `/tmp/qa-wire.log`, `/tmp/qa-idx.log`, `/tmp/qa-build1.log`, `/tmp/qa-build2.log`, `/tmp/qa-e2e.log`

## Release recommendation: **PASS — ready to release**

All required suites pass with zero failures, including the full 52-test Playwright suite (8.7 min), the new 4-test expanded-scenario e2e spec, the existing Chinese Checkers renderer/engine specs, and the `sprint.spec.js` AI-opponents test for Chinese Checkers Quick Play and `tableSeat1`. No blocking defects were found.

---

## 1. Automated test counts

| Suite | Command | Result |
| --- | --- | --- |
| Root unit tests | `node --test tests/*.test.js` | **48 passed, 0 failed** |
| Game engines | `npm run test:games` | **896 passed, 0 failed** (incl. 25 Chinese Checkers tests) |
| AI | `npm run test:ai` | **432 passed, 0 failed** (21.1 s; no flaky rerun needed; incl. 11 Chinese Checkers AI tests) |
| Wire worker | `npm --prefix wire test` | **46 passed, 0 failed** |
| idx guides/tests | `cd ../idx-getops-net && node --test scripts/*.test.mjs` | **94 passed, 0 failed** |
| Build determinism | `npm run build` (twice) | **PASS** — status and diffstat identical between runs; no unwanted generated-file diffs; word list unchanged at **115,855 words / 898,489 bytes** |
| Full browser suite | `npx playwright test` | **52 passed, 0 failed** (8.7 min, 1 worker) |

### Full Playwright breakdown (52 tests)

| Spec | Passed |
| --- | ---: |
| `tests/e2e/chinese-checkers-scenarios.spec.js` (new) | 4 |
| `tests/e2e/chinese-checkers.spec.js` | 5 |
| `tests/e2e/discovery.spec.js` | 3 |
| `tests/e2e/expansion.spec.js` | 6 |
| `tests/e2e/identity.spec.js` | 3 |
| `tests/e2e/release.spec.js` | 14 |
| `tests/e2e/sound.spec.js` | 1 |
| `tests/e2e/spa.spec.js` | 9 |
| `tests/e2e/sprint.spec.js` | 5 |
| `tests/e2e/word-duel-draft.spec.js` | 2 |
| **Total** | **52** |

---

## 2. Scope verification evidence

### Shared scenarios (`shared/chinese-checkers.js`)

- **PASS.** All 8 scenarios registered and validated: `classic`, `ffa3`, `ffa4`, `teams4side`, `teams4opposite`, `ffa6`, `pairs6`, `teams6`.
- 6P scenarios (`ffa6`, `pairs6`, `teams6`) default to **6 pegs**, accept 6/10; 4P scenarios accept 6/10 default 10; 3P defaults 10; classic remains 2 seats / 10 pegs / triangles `[0,3]`.
- Team mappings are correct: Side Swap `[0,1,0,1]` on triangles `[0,3,1,4]` (adjacent teammates swap sides); Opposite Partners `[0,1,0,1]`; Pairs `[0,1,2,0,1,2]`; 3v3 `[0,1,0,1,0,1]`.
- Normalization rejects bogus scenario/pegs and falls back to valid defaults (unit + worker tests).

### Engine and AI (`js/games/chinese-checkers.js`, `js/ai/chinese-checkers.js`, `js/ai/index.js`)

- **PASS.** Seats 0..5 supported across engine, renderer, AI and AI dispatcher (`js/ai/index.js` now accepts seat indexes 0..5).
- Team wins require every teammate home; FFA wins on own home; `winningSeats`, `winnerTeam`, `winnerLabel` and turn wrapping verified in engine tests.
- Ad hoc probe: all 8 scenarios played to completion under seeded AI with deterministic results; identical repeat games for every scenario; team/FFA winner fields valid.
- Ad hoc wrapper probe: 105 `chooseMove('chinese-checkers', …)` combinations (all 7 expanded scenarios × seats 0..5 × easy/regular/pro) all returned legal moves without mutating state; max latency recorded **10.1 ms**, well under the 150 ms test budget. Existing full-game/determinism/pro-strength tests pass.

### Lobby and online regression (`js/views/lobby.js`, `css/game-platform.css`)

- **PASS.** E2E scenarios test confirms all 8 option labels, pegs selector defaults, local AI table start through `START_SOLO_TABLE` options, 6 players / 5 AI tags, 5-AI turn cycle returning to human, and New game reset preserving the 6P scenario.
- Existing **Quick Play** button still present for Chinese Checkers; **3 named AI opponent rows** still present; **Create Table** online 2P Classic still opens a Host table waiting for opponent.
- `sprint.spec.js` AI opponents test passed for Chinese Checkers: Quick Play visible, `tableSeat1` shows the named AI/avatar/difficulty, role Host, board visible.

### Wire (`wire/src/lobby.js`, `wire/src/table.js`, `wire/src/util.js`)

- **PASS.** `START_SOLO_TABLE` allows `chinese-checkers` local AI tables; `sanitizeTableOptions(raw, game)` sanitizes options in init, summary and normalize paths.
- New worker test passed: `ffa6/6`, `teams6/10` preserved; `bogus/4` sanitized to `classic/10`; table is `singlePlayer: true`, status `playing`.

### Renderer and CSS (`js/renderers/chinese-checkers.js`, `css/games/chinese-checkers.css`)

- **PASS.** 60° perspective rotations verified for all seats (`rotation = ((6 - startingTriangles[seat]) % 6) * 60`), with seat-1 `is-flipped`/180° classic behavior unchanged.
- 2/3/4/6-player HUD verified: all six seat colors, `You`/`AI` tags, team labels (`Is-teams`, `Team · …`), all 6 seat goal tints, progress `0/6` in 6P, winner seats highlighting.
- Responsive check passed at **390×844** and **1366×768** for expanded 6P team table with no document scroll before/after a move.
- Ad hoc rotation probe at 390×844 and 1366×768 for 3P/4P/6P seats 1–5: all 121 holes stayed inside the stage and no document scroll; the rotated rectangular `.cc-board` element’s axis-aligned box exceeds the stage, but the 6-fold-symmetric star/holes remain fully visible (no visible clipping; `overflow` is transparent margin).
- Existing classic renderer/sound/hover/animation tests remain green.

### Jump animation cutoff and AI wait

- **PASS.** `hopAnimationDuration` exported from `js/renderers/chinese-checkers.js`; computes `leadIn + hops * hop + landing` (150 + 190/hop + 140 ms).
- Long-chain unit test passes: 8-hop path emits `jump:0`…`jump:7`, then `land`, keeps the ghost through landing, and clears all timers without cutoff.
- Table AI wait verified in `js/views/table.js:973-986`: delay is `max(baseAIIDelay, hopAnimationDuration(state.lastMove) + 120)` unless reduced motion, so the next AI move cannot cancel a long hop animation. (No dedicated per-move table timing test exists; renderer long-chain timing is unit-tested and table logic verified by inspection.)
- E2E chain-jump animation and audio cue test passed.

### Guides and cache busting

- **PASS.** `shared/guides/strategy.js` and `../idx-getops-net/experiences/lodalite-guides/strategy.js` are identical (`diff` exit 0); idx tests 94/94 pass.
- **PASS.** All local CSS links, import-map entries, and module scripts in `index.html`, `lobby.html`, `table.html` use `v=20261226a`; import maps include `/shared/chinese-checkers.js?v=20261226a` (292 local versioned refs per HTML file).

---

## 3. Defects and caveats

### Blocking defects

**None.**

### Non-blocking notes

- **6-peg win interpretation:** `targetHolesForSeat` returns all 10 holes of the target triangle while `homeHolesForSeat` fills the 6 tip-side holes; `isSeatHome` wins when any 6 pegs occupy the target triangle. This matches tests and all suite results, but if the intended 6-peg rule is strictly the 6 tip-side holes of the opposite triangle, this would need tightening. No test/spec in the repo requires the stricter subset.
- **AI tie-break randomness:** AI tie-breaks still use `Math.random` (existing behavior); seeded determinism is verified by tests that stub `Math.random`, and engine state transitions are fully deterministic.
- **Table AI animation wait:** verified by code inspection plus renderer long-chain tests; a dedicated table timing test would be a useful future addition, not required for this release.
- **External idx script:** `index.html`/`lobby.html`/`table.html` retain the external `idx.js?v=20261224-lodalite-2` query (not a local Lodalite asset and outside the local cache-bust bump).

## Recommendation

**PASS — ship.** All required suites, the full browser suite, expanded-scenario e2e, online 2P regression, deterministic build, guide sync and cache-bust checks pass with no blocking defects.
