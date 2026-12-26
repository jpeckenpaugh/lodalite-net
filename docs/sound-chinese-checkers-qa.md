# Chinese Checkers polish + simple sounds — QA report

- **Audit date:** 2026-12-25
- **Repository:** `/Users/jarad/git/lodalite-net` (HEAD `d277b90` + uncommitted sprint work)
- **QA-owned artifact:** `docs/sound-chinese-checkers-qa.md` (this report). No product files or tests were modified, committed, or pushed.
- **Logs/artifacts:** `/tmp/e2e-full.log` (full Playwright run), `/tmp/qa-extra.log` (additional real-table browser probe + fake AudioContext checks). The ad hoc probe script lives at `/tmp/qa-extra.mjs` outside the repository.
- **Contract:** `shared/sound-chinese-checkers-sprint-contract.md`

## Release recommendation: **PASS — ready to release**

All required automated suites and contract acceptance checks pass, including 46/46 Playwright tests, 888 game-engine tests, 429 AI tests, 44 wire tests, 48 root unit tests, and a deterministic build. One **low-severity, non-blocking sound polish defect** was found in an additional browser probe: starting a Euchre rematch emits one stray generic `move` cue before any action in the new match (`js/views/euchre.js:1535-1540`). It does not affect gameplay, persistence, tests, Chinese Checkers, or any other game. Fix recommended as a follow-up; not a release blocker.

---

## 1. Automated test suites

| Suite | Command | Result |
| --- | --- | --- |
| Root unit tests (incl. `tests/sound.test.js`) | `node --test tests/*.test.js` | **48 passed, 0 failed** |
| Game engines (incl. Chinese Checkers 21 tests) | `npm run test:games` | **888 passed, 0 failed** |
| AI opponents | `npm run test:ai` | **429 passed, 0 failed** |
| Wire worker | `npm --prefix wire test` | **44 passed, 0 failed** |
| Build determinism | `npm run build` (twice) | **PASS** — asset SHA-256 hashes identical between runs, no diff from working tree, no unexpected generated-file changes |
| Full browser suite | `npx playwright test` | **46 passed, 0 failed** (8.5 min) |

### Full Playwright breakdown (46 tests)

| Spec | Tests passed |
| --- | ---: |
| `tests/e2e/chinese-checkers.spec.js` (new) | 5 |
| `tests/e2e/sound.spec.js` (new) | 1 |
| `tests/e2e/discovery.spec.js` | 3 |
| `tests/e2e/expansion.spec.js` | 6 |
| `tests/e2e/identity.spec.js` | 3 |
| `tests/e2e/release.spec.js` | 14 |
| `tests/e2e/spa.spec.js` | 9 |
| `tests/e2e/sprint.spec.js` | 5 |
| **Total** | **46** |

The full run covers shell/routing/history/identity/settings, discovery, catalog/rules for all 50 games, solo/AI/4-seat flows, invite/rematch/watch, responsive layouts, redaction, and the new Chinese Checkers + sound specs.

Additional QA probe on real table pages (not persisted as test files) passed **23/24 checks**; the single failed check is the Euchre rematch defect below.

---

## 2. Sound system verification

### Contract/API and unit coverage (`tests/sound.test.js`: 8 tests)

- `js/sound.js` exports all contract functions and `SOUND_CHANGE_EVENT`.
- All 11 names map to synth functions: `click`, `select`, `deselect`, `invalid`, `move`, `jump`, `land`, `win`, `lose`, `notify`, `toggle`; unknown/empty names are no-ops returning `false`.
- Synthesized Web Audio only (oscillator/gain envelopes); no audio files and no network requests. Ad hoc probe monitored media-extension requests during Chinese Checkers play: **0**.
- Graceful no-op when `AudioContext` is unavailable or sound is disabled; `playSound` never throws.
- `sound` defaults to `true` in `js/settings.js`, persists in `localStorage['lodalite.settings']`, survives fresh module load, and excludes unknown values.
- `toggleSound` / `setSoundEnabled` persist and dispatch `lodalite:sound-change`.

### HUD speaker + Settings sync

- `#sound-btn` is present immediately before the fullscreen button in `index.html`, `lobby.html`, and `table.html`, marked `data-silent`, with `volume` icon, muted slash/dim CSS (`.sound-btn.is-muted` + `::after` slash), dynamic `aria-label`/`title` (`Mute sound` / `Unmute sound`), and consistent `aria-pressed`.
- **E2E `sound.spec.js` passed:** button visible and labelled on home; click mutes (label/title/`aria-pressed`/`is-muted` + `lodalite.settings.sound=false`); state persists across reload; Settings drawer Sound switch reflects `false`; enabling from Settings sets `aria-checked=true`, updates HUD label/pressed/unmuted, persists `true`, and creates audio nodes; muting suppresses further audio-node creation; lobby shell shows the same button.
- **Ad hoc real-table probe passed:** HUD button present and unmuted on Chinese Checkers table; muting from HUD persists `false`; Settings switch shows `aria-checked=false`; clicking Settings while muted creates **0** audio nodes; enabling from Settings plays only the `toggle` tone (660 Hz) and restores HUD label/unmuted state.

### Global UI click hook & duplicate-fire checks

- `initSoundEffects` is idempotent, plays on buttons/links/selects, and ignores `[data-silent]`, native/attribute disabled, `aria-disabled="true"`, non-controls, and already-prevented clicks (unit coverage).
- `#sound-btn` has `data-silent`, so enabling from HUD plays only the toggle tone after enabling (no leading global click); verified in `sound.spec.js` and ad hoc table probe.
- Muted state suppresses all Web Audio node creation; no audio nodes while muted.

### Generic Table/Euchre move & finish hooks

- `js/views/table.js:936-975`:
  - Generic `move` is excluded for `chinese-checkers` (`gameId !== 'chinese-checkers'`), so its hop sounds are not duplicated.
  - Move key is round + moveCount; same-state/re-render recomputation cannot double-fire.
  - Finish cue is keyed by `currentFinishedKey()` (round/moveCount/winner), so repeated renders of the finished state do not replay. Local win/lose vs spectator/draw `notify` branches cover 2-seat, single-player, and solo result shapes; all 50 games use `moveCount` (except Euchre, which has its own view and hook).
- **Ad hoc TTT AI game probe passed:** full game to results produced 5 `move` cues (480 Hz) and the outcome melody (`lose`: 392, 329.63, 261.63) **exactly once** with no duplicate finish cue.
- `js/views/euchre.js:1509-1543`:
  - Euchre action key includes hand number, phase, turn, play counts, passed count, and scores; initial render/duplicate state does not sound.
  - **Ad hoc full Euchre AI match (target 5) passed:** 114 `move` cues during play and the match finish cue **exactly once** (no duplicate); local/team/spectator outcome logic (`mySeat % 2`) is correct.
  - **Minor defect found on rematch transition** — see section 5.

---

## 3. Chinese Checkers verification

`tests/games/chinese-checkers.test.js`: **21 passed, 0 failed**; engine/AI behavior otherwise unchanged (only the pure `pathForMove` helper and engine method wrapper were added in `js/games/chinese-checkers.js`; existing tests kept intact).

### Perspective, HUD, spectator

- E2E passed for seat 0: board not flipped, Teal (seat 0) bottom, goals `Bottom → Top` / `Top → Bottom`, `You` on seat 0 only.
- E2E passed for seat 1: board has `is-flipped` + `matrix(-1...` computed transform, Gold bottom, seat 1 goal `Bottom → Top`, seat 0 goal `Top → Bottom`, `You` on seat 1 only; rotated clicks remain aligned (movable peg → destination produced a move).
- E2E passed for spectator: neutral non-flipped seat-0 perspective, no `You` tags, no movable holes, status `Teal to move`.
- Ad hoc real quick-play table as host (seat 0) confirmed non-flipped Teal-bottom view, correct goal labels, and one `You` tag.

### Hover/focus path hints

- E2E passed for both seat 0 and rotated seat 1:
  - Selecting a source shows no hover path initially; hovering destination shows `.cc-hover-path.is-visible` with **3 points** for start → intermediate → destination; source gets hover classes, intermediate gets `is-hover-intermediate`, destination gets `is-hover-dest`.
  - Mouse leave clears path + all hole hover classes.
  - Keyboard `focus` shows the full path again; `blur` clears it.
- Unit renderer tests additionally verify intermediate-hole classes and rotated seat-1 hover hints.

### Hop animation & reduced motion

- E2E passed:
  - Initial render and selections never animate (`0` ghosts/pending).
  - New move immediately books one ghost `.cc-hop-ghost`, one `.is-hop-pending` hidden destination peg (`opacity: 0`), board `.is-hop-animating`; ghost moves from source toward path destination; after landing all classes/ghost clean up and destination peg opacity is `1`.
  - Re-render of same state does not replay animation.
  - Reduced motion via `data-reduce-motion` and via `prefers-reduced-motion: reduce` skips ghosts/pending and lands state immediately.
  - Chain jump ghost follows every path hole (3-hole chain verified), with jump cues 680 Hz / 725 Hz then landing 360 Hz.
- Unit tests verify timing (`leadIn: 150`, `hop: 190`, `landing: 140` ms), stale-animation cancellation (no stale land cue), click suppression during animation (plays `invalid`), and reduced motion.
- Ad hoc real table probe confirmed a real move created ghost=1/pending=1 synchronously, destination hidden, and audible sequence `620` (select) → `480` (single-step move) → `360` (land), followed by `680` (next AI hop). No `880` global-click tone occurred. (The later `680` was the AI's subsequent animated hop, not a duplicate of the human move.)

### Chinese Checkers sounds

- Renderer plays `select` (620 Hz) on select, `deselect` (520 Hz) on deselect, `move` (480 Hz) for a single step, `jump` per hop (`680 + index*45`), `land` (360 Hz), and `invalid` when clicks are ignored during animation.
- No `win`/`lose` is played by the Chinese Checkers renderer; generic TableView finish hook owns that.
- No duplicate global click: every `.cc-hole` button is marked `data-silent` (`js/renderers/chinese-checkers.js:687`); ad hoc probe recorded no 880 Hz click during select or move.
- All sound calls are wrapped so sound module issues cannot break gameplay.

### Viewport fit

- E2E `fit` test passed at **320×568, 390×844, 844×390, 1366×768** for seats 0/1 and rotated hover path: no document scroll and board bounds within viewport.
- Ad hoc **real quick-play table page** check passed at the same four viewports: `scrollWidth/scrollHeight === innerWidth/innerHeight` at every size, board fully inside viewport, no page/console errors. Example board bounds: 320×568 → 296×336.5 inside (x=12); 1366×768 → 544×618.5 inside.

---

## 4. Regression / existing e2e

Full `npx playwright test` passed all 46 tests with 0 failures, including shell/routing (`spa.spec.js`), identity (`identity.spec.js`, release avatar/portrait flows), discovery (`discovery.spec.js`), catalog audit for all 50 games, AI/solo/multiplayer flows, and existing Chinese Checkers renderer/engine behavior. Note: existing e2e specs do not contain a full Chinese Checkers quick-play flow; the new `chinese-checkers.spec.js` uses a deterministic renderer harness, so QA additionally exercised real lobby → quick-play → table interaction in the ad hoc probe.

---

## 5. Defects and caveats

### Defect D1 (low severity, non-blocking): Euchre rematch emits a stray `move` cue

- **File/lines:** `js/views/euchre.js:1535-1540` (with `soundActionKeyPrev` set to the finished action key at line 1532).
- **Symptom:** After a Euchre match finishes and the host clicks **Rematch**, the new match state renders with `soundWasFinished === true`; the code resets `soundWasFinished`/`soundFinishedKey` and then falls through to compare `soundActionKeyPrev` (the finished-match key) against the new-match action key. Because they differ, `playSound('move')` fires before any action in the new match.
- **Repro (verified with fake AudioContext):**
  1. Start Euchre quick match (target 5 vs three AI) and play to results.
  2. Clear recorded tone frequencies at results.
  3. Click `[data-euchre-rematch]`.
  4. Observed tones: `880` (the button's global click) then **`480`** (generic `move` cue) before any new hand action.
- **Expected:** Rematch transition should be silent apart from any deliberate UI click; first `move` cue should require an actual action in the new match.
- **Suggested fix:** In the `if (soundWasFinished)` branch, record `soundActionKeyPrev = actionKey` and `return` (or skip the action-key comparison) for the finished → playing reset transition.

### Caveats / notes

- Euchre rematch was not covered by the committed automated suite; it was caught only by the additional ad hoc full-match probe.
- Chinese Checkers e2e uses a renderer harness for deterministic perspective/hover/hop/reduced-motion assertions; real quick-play integration was separately verified ad hoc (seat 0, sounds, mute/settings sync, four viewports).
- `tests/e2e/sound.spec.js` covers HUD/Settings/persistence on home + lobby; table sound-button + muted behavior was additionally verified ad hoc on the Chinese Checkers table.
- The cache-bust version query bump and importmap regeneration in `index.html`/`lobby.html`/`table.html` are consistent with the sprint work; no QA edits were made to those files.
