# Word Duel dictionary + live draft + placement animation — QA report

Date: 2026-12-25
Scope: shared/word-duel-sprint-contract.md (Agent A dictionary; Agent B draft relay + animation).
QA owned only this report; no product/test files were edited and nothing was committed/pushed.

## Overall result

**PASS — no blocking defects found.** All required test suites pass, the generated dictionary matches the pinned source exactly, the server-side draft relay rejects invalid/spectator/unseated traffic, and the placement animation is valid and reduced-motion safe.

## Test run summary

| Command | Result |
| --- | --- |
| `node --test tests/*.test.js` | PASS — 48/48 |
| `npm run test:games` | PASS — 892/892 (Word Duel file: 31/31) |
| `npm run test:ai` (run 1) | PASS — 430/430 |
| `npm run test:ai` (run 2) | PASS — 430/430 |
| `node --test tests/games/word-duel.test.js` | PASS — 31/31 |
| `node --test tests/ai/word-duel.test.js` | PASS — 13/13 |
| `npm --prefix wire test` | PASS — 45/45 |
| idx-getops-net `node --test scripts/*.test.mjs` | PASS — 94/94 |
| `npm run build` (run twice) | PASS both, deterministic (see below) |
| `npx playwright test` (full suite) | PASS — 48/48, including both new `word-duel-draft.spec.js` tests |

Note: an initial `npm run test:ai` launched concurrently with other heavy suites showed one non-Word-Duel latency failure (`tests/ai/farkle.test.js`: pro decision 207ms). Two subsequent clean runs passed 430/430; this was parallel-load contention, not a Word Duel regression.

## 1. Dictionary verification

- `node_modules/an-array-of-english-words` is pinned at **2.0.0, MIT**; `index.json` has 274,937 entries.
- Filtering `/^[a-z]{3,8}$/`, deduping, uppercasing and sorting yields **115,855** words, byte-for-byte equal to `js/games/word-duel-words.js` (exported count 115,855, `WORD_DUEL_DICTIONARY_SIZE` matches, array frozen, all lengths 3–8, unique and sorted).
- Generated header records source, license (MIT), CC0 Letterpress provenance, 3–8 filter, count, and "do not edit by hand". Build script reads only local pinned files; no runtime fetch and no external URLs in the generated module.
- `CENSUS`, `CENSUSES`, `CATS`, `DOGS`, `PLAYS`, `WORDS` are all in the dictionary and validate through `previewPlay`/`analyzePlacements` when placed legally; CENSUSES is covered as an 8-letter extension. Existing rejection tests for unknown, <3, >8, unconnected and wrong-center words still pass.
- Word Hunt dictionary is untouched (`js/games/word-hunt.js` unmodified; `word-duel.js` imports only `word-duel-words.js`).
- Performance: initial `legalMoves` returns 629 moves in ~9.5ms; AI Word Duel suite (13 tests, including comprehensive-dictionary opening list within 150ms budget and full AI games) passes in ~7.9s. The new opening-list test measured ~9.7ms.
- Guide wording updated to "comprehensive English dictionary (including plurals)"; `shared/guides/word-solo.js` and `../idx-getops-net/experiences/lodalite-guides/word-solo.js` are byte-identical (`diff -q` exit 0) and the idx guide tests pass.
- Build determinism: `npm run build` run twice exited 0; `js/games/word-duel-words.js` kept SHA-256 `2b5ff2c3…f7a91` and 898,489 bytes both times; working tree status unchanged before/after (build-assets/avatars do not clobber the generated word list).

## 2. Draft relay verification

- Server (`wire/src/table.js`) validates DRAFT: seated socket only, `game === 'word-duel'`, `placements` array ≤7, integer r/c 0–14, uppercase single A–Z letters; rebuilds objects to strip extra fields; relays `{type, game, fromSessionId, seat, placements}` to every other socket (other player + spectator, not sender); empty placements relay a clear; invalid/unseated/spectator requests get errors and are not relayed.
- `shared/protocol.js` adds `TABLE_IN.DRAFT: 'draft'` and `TABLE_OUT.DRAFT: 'draft'` only.
- Wire test `Word Duel draft relay validates and broadcasts staging to guest and spectator` passes and covers host→guest+spectator, guest→host+spectator, sender gets no echo, extra fields (`secret`, `rack`, `tileId`, `extra`) stripped, empty clear, spectator/visitor rejection (`NOT_SEATED`), and invalid placements/missing draft rejected (`BAD_REQUEST`) with no relay.
- Browser e2e (`tests/e2e/word-duel-draft.spec.js`, 3 browser contexts) confirms: host stages → guest and spectator see tentative `.is-draft` cell with letter/seat/aria label before Play; second tile updates both; Undo shrinks both; Clear removes drafts everywhere; Play commits tiles for all three, clears drafts, and committed cells animate; guest turn drafts appear on host + spectator; spectator has no rack tiles and host does not gain guest rack tiles (no rack leak); guest Clear leaves guest's rack intact.

## 3. Placement animation verification

- Renderer tracks seen tile keys per board element in a `WeakMap`: initial render has 0 `.is-placing` cells; unrelated option/selection re-renders do not replay old animations; newly staged local, incoming remote draft and newly committed tiles receive `.is-placing` plus `data-placing` (`staged`/`draft`/`committed`) and a small stagger delay.
- CSS defines `@keyframes wd-tile-place` (opacity + translateY/scale only, 180ms, scoped under `.t-board.game-word-duel`), with `[data-reduce-motion]` ancestor/board selectors and `@media (prefers-reduced-motion: reduce)` disabling animation.
- Independent browser check confirmed computed `animation-name: wd-tile-place` (`0.18s`) for local staged tiles, remote draft tiles and guest committed tiles; unrelated re-render shows `none` and 0 `.is-placing`; `emulateMedia({ reducedMotion: 'reduce' })` yields `none`; e2e also confirms host `reducedMotion` context and `html[data-reduce-motion]` yield `none` while drafts still render.
- E2E MutationObserver confirmed the host's committed animation class appears on the optimistic render (host committed `.is-placing` is intentionally transient and is removed by the subsequent state echo; guest/spectator retain it on their committed render).
- No document horizontal/vertical overflow was detected at 1280×800 on host/guest/spectator in both e2e tests; animation uses transforms/opacity only so it does not shift layout.

## 4. Caveats / non-blocking observations

- Wire tests do not explicitly include a DRAFT request for a non-`word-duel` game; the guard is present by code inspection (`table.game !== 'word-duel'` → `BAD_REQUEST`) but is untested at the wire layer.
- The reduced-motion CSS rule `.t-board.game-word-duel[data-reduce-motion]` only matches if the attribute is on the board itself; actual `html[data-reduce-motion]` is covered by the sibling `:is([data-reduce-motion] *)` selector and the media query (both verified in browser).
- The new e2e `findWordPlan` derives a playable word from the random rack and retries up to 4 tables; it passed on this run.
- `docs/word-duel-feedback-qa.md` is the only file added by QA.

## Recommendation

**Ship / accept both workstreams.** Dictionary generation and rules are deterministic and fast; draft relay is validated server-side and leaks no unstaged rack tiles; placement animation works, does not replay, respects reduced motion, and does not cause overflow. Optionally add one wire assertion that DRAFT on a non-Word-Duel table is rejected with `BAD_REQUEST`.
