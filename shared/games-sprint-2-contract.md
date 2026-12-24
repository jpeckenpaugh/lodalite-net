# 10-game expansion — Sprint 2 contract

Each game subagent owns EXACTLY these files (create/overwrite):
- `js/games/<id>.js` (+ `tests/games/<id>.test.js`)
- `js/ai/<id>.js` (+ `tests/ai/<id>.test.js`)
- `js/renderers/<id>.js`
- `js/art/<id>.js`
- `css/games/<id>.css`

Do not edit any other file (no `shared/`, `table.js`, `table-render.js`, `lobby.js`,
`ai/index.js`, `games/index.js`, `art.js`, HTML, or other games). PM integrates
registry/lobby/art/AI wiring and tests. Do not commit or push. Node is ESM
(`"type":"module"`), no external dependencies. Node 26 is available.
Tests run with: `node --test tests/games/<id>.test.js tests/ai/<id>.test.js`.

IDs: `spades`, `cribbage`, `dominoes`, `yacht`, `gomoku`, `quarto`, `mancala`,
`chinese-checkers`, `mastermind`, `mahjong-solitaire`.

Shared helpers you may import (already present):
`shared/opponents.js` exports `getOpponents(gameId)` (array of 3 opponents with
`name`, `avatar`, `difficulty`, `accent`) and `AI_DIFFICULTY_LABELS`.

## Shared platform facts

Every engine (`js/games/<id>.js`) is pure, DOM-free, JSON-serializable (no
functions/Map/Set/undefined-only fields), never mutates input state, throws a
clear `Error` on illegal move/out-of-turn/finished state:

```js
export const <camelName> = {
  id: '<id>', name: '<Display Name>',
  createState(round = 1, options = {}) -> state,
  legalMoves(state) -> move[],          // [] when finished
  applyMove(state, move, seatIndex) -> newState
};
export default <camelName>;
```

State always has `game`, `turn` (0|1 or 0..3), `status:'playing'|'finished'`,
`winner: null|0|1`, `round`, `winnerLabel?` (string), `moveCount`, plus any game
fields. `applyMove` validates `seatIndex === state.turn` and legality (match
against legalMoves or validate equivalent rules), rejects finished games, and
increments `moveCount`. State must survive `JSON.parse(JSON.stringify(state))`.

Seat conventions:
- 2-seat games use the existing host-authoritative table: seat 0 = host/South,
  seat 1 = guest/AI. Human seat 0 moves first unless stated.
- `spades` is a 4-seat local-AI table: seat 0 = human host (South), seats 1/2/3
  = recurring AI opponents from `getOpponents('spades')` (West/North/East),
  teams are South+North (0+2) vs West+East (1+3); `state.turn` is 0..3 and the
  host browser runs AI turns for seats 1..3. `winner` is 0 if the human's team
  wins else 1; `winnerLabel` is a readable team/seat label for results.
- `mastermind` and `mahjong-solitaire` are solo tables (`seats: 1`,
  `singlePlayer: true`): only seat 0 exists, `turn` stays 0, `mySeat` is 0 for
  the player and `null` for spectators. Use `winner: 0` for a win/clear and
  `winner: 1` (and `result: 'lost'|'stuck'`) when the player fails; `winnerLabel`
  may be `'Codebreaker'`/`'Solver'` or omit it.

Randomness must be deterministic given a seed stored in state/options when
feasible (shuffle/dice/deals/AI simulations). `createState(round, options)` may
default a random numeric seed in `state.seed`; tests should pass `{seed}`.

AI (`js/ai/<id>.js`):
```js
export function chooseMove(engine, state, level, seat, legal) -> legal move | null
export default chooseMove;
```
`level` is `'easy'|'regular'|'pro'`; `legal` is `engine.legalMoves(state)`.
Never throw on normal states; validate the candidate is one of `legal` and fall
back to a random legal move. Easy: loose/random with occasional mistakes.
Regular: sensible tactics. Pro: stronger heuristic/search/deduction. Keep
typical latency <150ms (budget searches; deterministic tests should not flake).
Use Math.random only for tie-breaks/fallback. For solo games the AI module is
still required and tested (Mastermind: a solver that chooses legal guesses;
Mahjong: returns a legal matching pair).

Renderer (`js/renderers/<id>.js`):
```js
export function render(boardEl, options) { ... }
export default render;
```
`options` = `{ state, interactive, legalMoves, selectedFrom, mySeat, onMove, onSelect }`.
- `boardEl` is the full table stage (default topline/seats hidden for plugin
  games). Set `boardEl.className = 't-board game-<id>'`, clear with
  `boardEl.replaceChildren()`, build DOM with `createElement`/`textContent`
  (escape any dynamic strings), attach fresh listeners each render.
- Re-render fully from state/legalMoves/selectedFrom every call; no timers,
  network, or DOM-state persistence. Use `onMove(exactLegalMoveObject)`; for
  two-step selection use `onSelect(value)` and clear with `onSelect(null)`.
- `interactive` is true only when the human viewer may act on the current turn
  (playing). Disable/ignore otherwise. For 2-seat games the host is seat 0 and
  the guest is seat 1, so `mySeat` is 0 or 1: show the viewer's own hand/tiles
  and hide the opponent's private info (show counts/backs); for spectators
  (`mySeat === null`) show only public info and no controls.
- For `spades`, show all four seats using `getOpponents('spades')` for seats
  1..3; only reveal seat 0's hand (the human), opponents show backs/counts and
  their bid; spectators see all hands hidden and no controls.
- Show turn/status/scores/winner inside the renderer. Must fit inside `boardEl`
  with no document scroll at 320x568, 390x844, 844x390, 768x1024, 1024x768,
  1366x768, 1920x1080. Put ALL styling in `css/games/<id>.css` scoped under
  `.game-<id>`/`.t-board.game-<id>`, using container queries (`cqw`/`cqh` or
  `cqmin`) or percentages; readable/tappable on mobile. No external assets.
  Do not depend on platform topline. Verify at least with a quick headless
  browser check if possible (Playwright is installed), but do not edit shared
  test files; temp scripts outside repo are fine.

Art (`js/art/<id>.js`):
```js
export const art = '<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">...</svg>';
export const mini = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">...</svg>';
```
Distinct, recognizable, Lodalite dark/teal/gold gem palette, inline SVG only.

## Games

### Batch A (spawn first)

1. **yacht** (2-seat, public info) — Yahtzee-style head-to-head scorecard race.
   5 dice, each player has their own 13-category scorecard. On your turn you may
   roll up to 3 times (hold any dice between rolls) then must choose an unused
   category. Players alternate turns; after both finish 13 categories, higher
   total wins (tie -> `winner:null`). Upper section: Ones..Sixes sum of matching
   dice; score 35 bonus if upper subtotal >= 63. Lower: Three of a kind (sum all
   dice), Four of a kind (sum all), Full House (25), Small Straight (30; 4
   consecutive), Large Straight (40; 5 consecutive), Yacht (50; five of a kind),
   Chance (sum all dice). State fields e.g. `dice`, `held`, `rollsLeft`, `phase`
   `'roll'|'score'`, `scorecards` (2 x category->number|null), `upperBonus`,
   `totals`, `seed`, `rngState`, `lastRoll`. Moves: `{type:'roll'}` (rolls
   unheld dice; can also include held mask/ids? keep holds as separate move
   `{type:'hold', die}` or include `held` indices in roll move; choose one clear
   API), `{type:'score', category}`. Legal moves: while rollsLeft>0 and phase
   roll -> roll (and hold toggles if separate); after at least one roll, scoring
   each unused category is legal; after 3rd roll only scoring. Renderer: dice
   with pips, hold toggles, roll button, both scorecards, current category
   previews, suggested/available categories clickable, totals/bonus. AI:
   easy random-ish category; regular holds obvious patterns; pro expected-value
   category choice approx.

2. **gomoku** (2-seat) — freestyle Gomoku on 15x15 board, five or more in a
   row wins (no forbidden moves). Seat 0 = black, seat 1 = white, seat 0 moves
   first. `board` 15x15 (`board[r][c]` null|0|1), move `{r,c}`. Win detection in
   4 directions; draw if board full. Renderer: 15x15 grid (lines/stones; ~225
   buttons or SVG hit targets), last move marker, legal hover, turn/status,
   winner line highlight. AI: easy random near stones; regular pattern
   offense/defense (open threes/fours, blocks); pro alpha-beta or threat-space
   search with candidate pruning, budgeted, must block immediate wins.

3. **quarto** (2-seat) — 4x4 board, 16 unique pieces; each piece has 4 binary
   attributes (e.g. `{id, color, shape, fill, height}` bitmask or booleans).
   Turn flow: `phase:'choose'|'place'`. At game start seat 0 has `givenPiece:null`
   and must first choose a piece for seat 1: move `{type:'choose', piece}` (also
   used at start, or include `phase:'choose'` with turn 0 at start). After
   choose, turn switches and opponent must place `givenPiece` in an empty cell:
   `{type:'place', r,c}`; if that completes any row/column/diagonal of 4 pieces
   sharing at least one attribute, placer wins immediately; otherwise placer
   now chooses the next piece for opponent (`turn` switches on choose, stays
   with placer during choose? Define clearly: after a non-winning place, the same
   player immediately chooses a piece for the opponent, then turn switches).
   Legal moves must reflect what `state.turn` can do. State: `board` 4x4 (piece
   id or null), `available` remaining piece ids, `givenPiece`, `phase`, `turn`,
   `winner`, `winningLine?`. Renderer: 4x4 grid with pieces drawn by attributes,
   available tray, selected/given piece highlight, choose/place interactions,
   winning line highlight. AI: easy random; regular avoid giving immediate win
   + take win; pro deeper minimax/threat avoidance (budgeted).

4. **mancala** (2-seat Kalah) — 6 pits per player + store, 4 stones each.
   Seat 0 owns pits 0..5 (rendered bottom, left-to-right), seat 1 owns pits
   6..11 (top). Counter-clockwise sowing: from seat 0 pit index i, drop into
   subsequent pits moving toward/through seat 0's store then seat 1's pits,
   skipping opponent's store; from seat 1 symmetric. Last stone in own store ->
   extra turn. Last stone in own empty pit -> capture that stone + opposite
   pit's stones into own store (only when own pit was empty before sowing).
   When a player's pits are all empty after a move, remaining stones go to the
   player whose pits are non-empty (or end immediately; document), game ends,
   higher store total wins (tie null). Moves `{pit: 0..5}` meaning the current
   player's own pit index (0..5) or absolute; pick one and document; legalMoves
   only non-empty own pits. State includes pits [12], stores [2], turn, seed
   not needed. Renderer: board with 12 pits + 2 stores, stone counts/icons,
   legal pits highlighted, turn/scores. AI: easy random; regular/ pro evaluate
   extra turns/captures + shallow minimax/alpha-beta.

5. **mastermind** (SOLO, seats 1) — 4 pegs, 6 colors (ids 0..5 or letters
   A..F), repeats allowed, 10 guesses. `createState(round, options)` picks a
   secret from seed/options. `turn` is always 0; moves `{guess:[c,c,c,c]}`.
   Feedback per guess: `exact` black pegs (right color & position), `misplaced`
   white pegs (right color wrong position, duplicates handled correctly).
   Solved -> finished, `winner:0`, `result:'won'`. After 10th wrong guess ->
   finished, `winner:1`, `result:'lost'`. `legalMoves` returns all 6^4 guesses
   (1296) while playing (or allow any valid guess via applyMove and return full
   list; tests/AI need it). State: `guesses: [{guess, exact, misplaced}]`,
   `secret` (hide in renderer until finished), `maxGuesses:10`, `colors`,
   `pegs`. Renderer: history rows with feedback pegs, current guess builder
   (palette buttons + slots, clear/backspace), submit, remaining guesses, secret
   reveal at finish; spectators see only history (no builder), secret hidden
   until finished. AI: solver `chooseMove` picks legal guess: easy random,
   regular/pro minimax-ish or elimination using feedback history (pro stronger),
   budgeted (<150ms), deterministic-ish.

### Batch B (spawn after Batch A)

6. **spades** (4-seat local AI, seats 0..3, human seat 0) — standard 52-card
   partnership trick-taking to target 500 (options.target override for tests,
   default 500; rounds/deals auto-continue via move `{type:'nextDeal'}` or
   engine auto-deals when a team reaches target; choose clear flow). Seats:
   South 0 (human), West 1, North 2 (partner), East 3. Teams: 0+2 vs 1+3.
   Dealer rotates each hand. Phase `'bidding'|'play'|'roundEnd'|'finished'`.
   Bidding: each seat bids 0..13 (0 = nil optional: if you support nil, score
   nil +100/-100 and partner's bid must be >=1; otherwise bids 1..13 only —
   document either; simplest is 1..13, no nil). Bids sequential from left of
   dealer, one turn around; moves `{type:'bid', bid}`. Play: 13 tricks, holders
   follow suit if able, must follow suit; spades are always trump; leading
   spades allowed any time (document); trick winner leads next. Moves
   `{type:'play', card}`. Scoring per team: bid met -> 10*bid + 1 per overtrick
   (bag); 10 accumulated bags -> -100 and reset bags; bid failed -> -10*bid
   (bags for that hand not counted; document). First team to >= target after a
   hand wins; winner 0 if human's team wins else 1; `winnerLabel` team label
   (e.g. 'South & North' / 'West & East' or seat name). State includes hands
   (4 x 13 cards), phase, turn, bids, tricksWon, trick, currentTrick, scores,
   bags, dealer, round/handNumber, target, lastTrick/lastHand, seed, winner,
   winnerLabel. Renderer: 4-seat table like Hearts, human seat 0 hand visible,
   opponent backs/counts, bidding buttons/controls, tricks, team scores/bids/
   bags, trick winner, status; spectators no hands/controls. AI: easy loose/
   random; regular/pro bidding (spade count, high cards, voids, partner bid)
   and card play (follow suit, ruff, draw trumps, partner awareness, bag
   avoidance).

7. **cribbage** (2-seat, hidden hands/crib) — standard 2-player cribbage to
   121. 52-card deck, one player dealer; deal 6 each; each discards 2 to
   dealer's crib (moves: `{type:'discard', card}` x2 or `{type:'discard', cards:[a,b]}`;
   prefer `{type:'discard', card}` sequential, phase `'discard'`); cut card
   (`{type:'cut'}` by non-dealer or automatic; phase `'peg'`); pegging to 31
   alternating starting with non-dealer (play `{type:'play', card}`), score 15s
   (2), 31 (2), pairs/triples/quads (2/6/12), runs (length of run), last card
   (1) or 31; "go" when cannot play <=31 passes, other keeps going; then
   non-dealer counts hand (the "show") selecting scoring? Make scoring automatic
   with `{type:'show'}` or auto-advance; then dealer counts hand then crib
   (`{type:'show'}` sequential). Score all combinations for fifteens, pairs,
   runs (with multiplicity), flush (4 hand + cut for non-crib; crib needs 5),
   his nobs (J matching cut suit). First to 121 wins immediately (during
   pegging/show; dealer wins ties on pegging? standard: first to 121; game ends
   immediately). Move API should be simple and explicit; document phases. State
   has hands (hidden), crib, cut, starter, pegging count, pegging cards,
   lastPlayer, scores, dealer, phase, winner. Renderer: 2-seat table, own hand
   visible (mySeat), opponent hand + crib backs/counts, crib revealed at show,
   pegging trail/count, scores/race to 121, discard/play/go/show buttons, status
   banner. AI: easy random/loose; regular keep 15s/pairs/runs, discard to crib
   sensibly, pegging basic; pro stronger discard/pegging + hand evaluation.

8. **dominoes** (2-seat, hidden tile hands) — standard draw dominoes with a
   double-six set (28 tiles `[a,b]` 0..6, each pair once), 7 tiles each; first
   deal 7, remaining 14 form boneyard. Play to 100 points across deals (or
   `options.target`, default 100). Phase `'playing'|'roundEnd'|'finished'`.
   Moves: `{type:'play', tile:[a,b]|id, side:'left'|'right'}` (first tile any;
   subsequent must match an open end; side ignored/defined when open ends equal
   or first tile), `{type:'draw'}` when you have no playable tile and boneyard
   non-empty (draw one tile; can continue drawing as needed; if drawn playable
   you may play it instead), `{type:'pass'}` when boneyard empty and no
   playable tile; `{type:'nextDeal'}` (or auto-continue) between deals. When a
   player empties their hand: round ends, winner scores sum of opponent's
   remaining pips; if blocked (both pass / no playable tiles and boneyard
   empty): lower pip count wins the round and scores difference (tie -> no
   score). First to >= target wins match (tie impossible/draw null if both?).
   Track open ends `left`, `right`, chain, boneyard, hands, scores, turn,
   passed. Renderer: table with chain (tiles), open-end highlights, viewer's
   own hand fanned/tiles clickable with side choice when both ends legal,
   opponent hand backs/count, boneyard count, scores/turn, pass/draw buttons.
   AI: easy random playable; regular play high pips/save doubles; pro block
   opponent/count pips.

9. **chinese-checkers** (2-seat) — standard 121-hole 6-point star board, two
   opposite home triangles of 10 pegs each (seat 0 bottom, seat 1 top), race to
   fill the opposite triangle. Moves: `{from, to}` where `to` is reachable by a
   single adjacent step into an empty hole, or by one or more consecutive jumps
   over adjacent pegs into empty holes (chain jumps allowed in a single move;
   path may be included/derived; document). State `board` (121 holes null|0|1
   or array), hole coordinate/id map exported, turn, winner when all 10 pegs
   occupy target triangle, `lastMove`/path. Renderer: SVG/DOM star board with 121
   holes, pegs, highlights for selected peg + legal destinations, click to
   select/move via onMove/onSelect, seat/turn/status. AI: easy random legal;
   regular greedy distance progress; pro heuristic (target progress, jump
   chains, blocking) budgeted.

10. **mahjong-solitaire** (SOLO, seats 1) — classic 144-tile turtle layout
    with layered tiles, 36 tile kinds x4 (or 34x4 + 8 bonus = 144; choose and
    document tile set, use clear glyphs/colors). `createState(round, options)`
    builds a seeded, guaranteed-solvable layout (e.g., generate by reverse
    removal of pairs from a valid turtle layout, shuffle tile kinds assigned to
    paired slots), nested/layered with `layer`, `x`, `y` grid coordinates and
    a tile `id`. A tile is "free" when no tile above overlaps it and it has no
    tile immediately to its left or right at the same layer (half-step layout
    rule; document exact geometry). Move `{a: id, b: id}` matching two free
    tiles of the same kind. State: `tiles` (remaining), `removed` ids/kinds,
    `selected?` handled renderer, `status`, `winner:0` when all cleared
    (`result:'cleared'`), `winner:1` (`result:'stuck'`) when no legal matches
    remain, `legal`/computed. `legalMoves` returns all (or a capped list? must
    include all pairs needed; ok if huge but keep <~2000 objects) matching
    free pairs. Renderer: layered board view sized to fit, tile glyphs, free
    tile affordance, selected tile highlight, click two matching free tiles ->
    onMove exact legal pair, remaining tile count, stuck/cleared result, hint
    highlight optional. Spectators can watch (no controls). AI: picks a legal
    matching pair (easy random; regular/pro prefer freeing more tiles / avoid
    stuck, budgeted) for tests.

## Testing expectations
- Engine tests: create/deal determinism with seed, legal moves shape,
  illegal move/out-of-turn/finished errors, core rule edge cases, full games
  (scripted or AI-driven loop), immutability/JSON round-trip.
- AI tests: never throws; returned move deep-equals one of legal moves for all
  levels; full AI-vs-AI or AI-driven games terminate; latency sanity; difficulty
  sanity where feasible.
- Renderer/art: `node --check`; renderer smoke with DOM shim or headless browser
  for key phases (playing, finished, spectator, hidden info); CSS balanced and
  scoped.
