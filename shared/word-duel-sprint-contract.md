# Word Duel dictionary + live placement sprint

Two parallel workstreams; do not edit another agent's files or commit/push.

## Agent A — dictionary (an-array-of-english-words)
Own ONLY: `scripts/build-word-lists.mjs` (new), `js/games/word-duel-words.js`
(generated), `js/games/word-duel.js`, `tests/games/word-duel.test.js`,
`tests/ai/word-duel.test.js`, optionally the Word Duel guide wording in BOTH
`shared/guides/word-solo.js` and `../idx-getops-net/experiences/lodalite-guides/word-solo.js`
(keep them byte-identical).

- `an-array-of-english-words@2.0.0` is installed as a devDependency (index.json
  array of 274,937 lowercase alpha words; MIT package, data derived from CC0
  Letterpress list). `npm run build:words` should regenerate
  `js/games/word-duel-words.js` deterministically.
- Build script: read `node_modules/an-array-of-english-words/index.json`, keep
  `/^[a-z]{3,8}$/` (Word Duel keeps 3–8 letter rule; document if needed),
  dedupe, uppercase, sort; generate a local ESM module exporting the word list
  compactly (single space/newline string + `export const WORD_DUEL_DICTIONARY`
  / default array or split helper — choose efficient parse/size). Record
  source/license in the generated header and script comment. Do not fetch at
  runtime; no external requests.
- Update `js/games/word-duel.js` to use the new dictionary for valid words
  (Word Hunt's small dictionary stays untouched). Keep all existing rules,
  move shapes, scoring, AI contract, MAX_WORD_LENGTH=8, JSON-safety, and
  deterministic behavior. Check legalMoves/AI performance with 115k words
  (3–8 letters) and add memo/pruning if needed (typical legalMoves/AI latency
  still reasonable).
- Add/update tests: `CENSUS`, `CENSUSES`, `CATS`, `DOGS`, `PLAYS`, `WORDS`
  are now valid; still invalid if not in list / <3 / >8 / not connected /
  wrong center; full AI games terminate; dictionary deterministic and no
  duplicate entries. Update existing tests that assumed old dictionary words.
- If guide wording claims a tiny/common-only list, update both guide copies
  to say comprehensive 3–8 letter English dictionary including plurals.

## Agent B — live draft relay + placing animation
Own ONLY: `shared/protocol.js` (add DRAFT message constants only),
`wire/src/table.js`, `wire/test/wire.test.js` (add tests), `js/views/table.js`,
`js/renderers/word-duel.js`, `css/games/word-duel.css`,
`tests/e2e/word-duel-draft.spec.js` (new; do not edit other tests).

1. **Live staging preview**:
   - While the turn player stages letters in Word Duel (from `onSelect`
     placements, before Play), relay the tentative placements to all other
     table sockets (other player + spectators). Do not reveal any rack tiles
     that are not staged. Include seat from server attachment.
   - Protocol: add `TABLE_IN.DRAFT: 'draft'`, `TABLE_OUT.DRAFT: 'draft'`.
     TableDO `TABLE_IN.DRAFT`: only seated socket; only game `'word-duel'`;
     validate `msg.draft.placements` array length <=7 with integer r/c 0..14
     and uppercase A-Z letters (ignore/strip other fields); relay
     `{type: TABLE_OUT.DRAFT, game, fromSessionId, seat, placements}` to every
     other socket (other player + spectators, not sender). Empty placements
     clears draft. Invalid/unseated/spectator requests ignored or error.
     Add wire tests for relay/validation/unseated rejection.
   - TableView: for gameId `word-duel`, on own staging change (`handleSelect`
     / clearing/undo/clear/submit/pass/new game) send `TABLE_IN.DRAFT` only
     when placement key changed; pass `remoteDraft` option to renderer; handle
     `TABLE_OUT.DRAFT` (store by seat/placements, render board, ignore own /
     ignore stale when not current turn). Clear remote draft on state move
     changes/game reset. Spectators receive/show drafts too.
   - Renderer: render remote/tentative draft placements on empty cells as
     tentative tiles (distinct style e.g. `.is-draft` + seat color, letter
     visible, aria label "tentative X being placed by ..."), only for current
     turn and not finished; do not expose during non-turn; local staging keeps
     working exactly. Spectator can see draft. Clear properly on empty draft.
2. **Placing animation**:
   - Add subtle placement animation when letters appear on the board: newly
     staged local tiles, incoming remote draft tiles, and newly committed
     move tiles animate into their destination square (e.g. ~160-200ms slight
     drop/scale/settle, optional small stagger). Track keys per boardEl so
     re-renders from unrelated option changes do not replay old animations;
     initial page render should not animate old committed tiles.
   - CSS keyframes scoped under `.game-word-duel`; transforms/opacity only, no
     layout shift/overflow; respect `[data-reduce-motion]` and
     `prefers-reduced-motion`.
3. Tests/e2e: add `word-duel-draft.spec.js` using two browsers (host create
   table + guest join, and spectator where practical): host stages letters ->
   guest sees tentative letters before Play (and clears on host Clear/Undo);
   guest stages -> host sees; Play moves to committed tile and draft clears;
   placement animation class appears on new staged/committed tiles, skipped
   under reduced motion; no document overflow; existing Word Duel tests and
   suite still pass. Run `node --test tests/games/word-duel.test.js
   tests/ai/word-duel.test.js` (note Agent A may be editing engine/tests
   concurrently; rerun after), `npm --prefix wire test`, and your e2e spec.
