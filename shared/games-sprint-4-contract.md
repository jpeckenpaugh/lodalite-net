# Lodalite 12-game expansion — Sprint 4 contract

Reach 50 total games by adding: `hex`, `onitama`, `abalone`, `blokus`, `tsuro`,
`love-letter`, `skull`, `farkle`, `freecell`, `2048`, `kenken`,
`spelling-bee`.

Each game subagent owns EXACTLY these files (create/overwrite):
- `js/games/<id>.js` (+ `tests/games/<id>.test.js`)
- `js/ai/<id>.js` (+ `tests/ai/<id>.test.js`)
- `js/renderers/<id>.js`
- `css/games/<id>.css`
- `js/art/<id>.js`
- `../idx-getops-net/experiences/lodalite-guides/expansion-<id>.js` (guide snippet)

Do NOT edit any other file (no shared/, table.js, table-render.js, lobby.js,
ai/index.js, games/index.js, art.js, HTML, other games, package.json, or other
repos). PM integrates registries/catalog/tests/HTML and copies guides. Do not
commit/push. Node is ESM (`"type":"module"`), no external dependencies. Tests:
`node --test tests/games/<id>.test.js tests/ai/<id>.test.js`.

IDs already added to `shared/protocol.js`, `shared/opponents.js`,
`shared/catalog.js`, HTML CSS links, and `js/views/table.js` plugin/local-AI
sets. Guide aggregator will later import `expansion-<id>.js`; file must be valid
ESM with `export default { "<id>": { ... } }`.

## Shared platform facts

Engine contract:
```js
export const <camelName> = {
  id: '<id>', name: '<Display Name>',
  createState(round = 1, options = {}) -> state,
  legalMoves(state) -> move[],          // [] when finished
  applyMove(state, move, seatIndex) -> newState
};
export default <camelName>;
```
State always has `game`, `turn`, `status:'playing'|'finished'`, `winner:null|0|1`,
`round`, `winnerLabel?`, `moveCount`, plus game fields. Pure, DOM-free, JSON-safe,
immutable, throws clear Error on invalid/out-of-turn/finished. Seeded
deterministic randomness in state/options where relevant. Moves plain objects
matched by TableView via stable JSON.

Seat modes:
- **2-seat** (`hex`, `onitama`, `abalone`, `blokus`, `tsuro`, `farkle`):
  seat 0 host/South, seat 1 guest/AI; host-authoritative table, spectators.
  Hidden hands/info (Farkle dice public; others public except any bag/deck order)
  handled by server redaction; renderer hides opponent private info.
- **4-seat local AI** (`love-letter`, `skull`): seat 0 human South, seats 1/2/3
  AI from `getOpponents(gameId)` (West/North/East); `state.turn` 0..3; host
  browser runs AI seats. `winner` 0 if human wins else 1; readable
  `winnerLabel`. Renderers show only seat 0 private info; spectators public.
- **Solo** (`freecell`, `2048`, `kenken`, `spelling-bee`): seats 1, `turn:0`,
  `mySeat` 0 player / null spectator; `winner:0` success, `winner:1` with
  `result:'stuck'|'lost'|'ended'|'gameover'` failure; `winnerLabel` optional.

AI contract:
```js
export function chooseMove(engine, state, level, seat, legal) -> legal move | null
export default chooseMove;
```
`level`: `'easy'|'regular'|'pro'`; must never throw, returns an exact object from
`legal`, random fallback; easy loose/random, regular sensible, pro stronger
search/heuristic budgeted (<150ms typical). Solo games still need a working AI
module + tests. For local-four AI, AI must only use its own private info and
public state (never peek at other hands).

Renderer contract:
```js
export function render(boardEl, options) { ... }
export default render;
```
`options = { state, interactive, legalMoves, selectedFrom, mySeat, onMove, onSelect }`.
Full stage: set `boardEl.className = 't-board game-<id>'`, clear via
`replaceChildren()`, rebuild from state each call with createElement/textContent,
attach listeners fresh. `onMove(exactLegalMoveObject)` from legalMoves;
two-step selection via `onSelect(value)`/`onSelect(null)`. `interactive` true only
when human can act. Show turn/status/score/winner. Must fit inside `boardEl` with
no document scroll at 320x568, 390x844, 844x390, 768x1024, 1024x768, 1366x768,
1920x1080; responsive CSS scoped under `.game-<id>`/`.t-board.game-<id>`, readable
and tappable on mobile; no external assets. Verify with headless Playwright where
possible (temp scripts outside repo).

Art contract (`js/art/<id>.js`): `export const art = '<svg viewBox="0 0 96 96" ...>...</svg>';`
and `export const mini = '<svg viewBox="0 0 64 64" ...>...</svg>';` distinct,
recognizable, dark/teal/gold Lodalite palette, no NaN/undefined/invalid XML.

Guide snippet contract (`../idx-getops-net/experiences/lodalite-guides/expansion-<id>.js`):
```js
export default {
  "<id>": {
    name: "<Display Name>",
    family: "Strategy"|"Cards & Dice"|"Solo"|"Word & Hidden",
    mode: "two-seat"|"local-four"|"solo",
    aliases: ["..."],
    summary: "<=180 chars plain text",
    rules: ["4-7 items <=190 chars"],
    controls: ["3-7 game-specific items <=180 chars"],
    advice: ["3-5 friendly tips <=190 chars"]
  }
};
```
No HTML/Markdown/newlines/NaN/undefined. Describe actual implementation, not
generic textbook. Controls = game-specific interactions only (not shared lobby/
table chrome). Validate snippet in your tests (import it relative path or check
file). Families: hex/onitama/abalone/blokus/tsuro = Strategy; love-letter/skull/
farkle/freecell = Cards & Dice; 2048/kenken = Solo; spelling-bee = Word & Hidden.
Modes: hex/onitama/abalone/blokus/tsuro/farkle = two-seat; love-letter/skull =
local-four; freecell/2048/kenken/spelling-bee = solo.

## Games

### Batch A — strategy boards

1. **hex** (2-seat) — 11×11 rhombus board; seat 0 (top/bottom edges) vs seat 1
   (left/right edges) (or documented orientation). Move `{r,c}` on empty cell.
   Win when player connects their two sides via BFS through own stones; no
   draws. State: `board` 11x11 null|0|1, `turn`, `winner`, `winningPath` (path
   cells), `lastMove`, `moveCount`. LegalMoves = all empty cells while playing.
   Renderer: rhombus 11x11 cell grid with distinct side borders/colors, stones,
   winning path highlight, last move, turn/status; tap cell. AI: easy random;
   regular shortest-path/connection heuristic + blocking; pro minimax/MCTS or
   union-find/virtual connection heuristic with budget, must block immediate
   connections.

2. **onitama** (2-seat) — 5×5 board; each seat has 1 Master (king) and 2
   Students (pawns), starts row 4 / row 0, Master center; 16 standard Onitama
   move cards (define exact card names/patterns in engine; 5 dealt: 2 per player
   + 1 side card). Moves `{card, from:{r,c}, to:{r,c}}`; play one of your two
   cards to move a piece; each card has student offsets and master offsets
   (student moves 1 step by card pattern; master may move 1 or 2 steps along the
   listed lines/diagonals — define clearly per standard cards); cannot land on
   own piece; capture opponent piece (Master capture wins). After move, played
   card swaps with side card (other player gets side card, played card becomes
   side). Also win if your Master reaches opponent's starting Master square
   (temple) after your move. State: `board` 5x5 pieces `{seat, role:'master'|'student'}`,
   `hands` [2 card ids], `sideCard`, `turn`, `winner`, `winningReason?`,
   `lastMove`, `moveCount`. Renderer: 5x5 board with master/student glyphs,
   card hands/side card panels showing movement patterns, legal destination
   hints, select card+piece+dest or click/card flow; fit mobile. AI: easy random;
   regular/pro minimax alpha-beta depth 2–4 budgeted with material/center/temple
   heuristic.

3. **abalone** (2-seat) — hex board 61 cells (inlaid hexagon side 5); 14 marbles
   each, initial rows documented (seat 0 top rows, seat 1 bottom rows or vice
   versa). Move 1–3 own marbles in a contiguous straight line to the adjacent
   hex in the same direction; moving 1 or 2 into opponent marbles can push
   (sumito) if own count > opposing count and the line beyond is empty or off
   board (eject off board); cannot push 3; can't move own group if blocked. Win
   by ejecting 6 opposing marbles. Moves `{marbles:[cellIds], to:cellId}` or
   `{from:[...], dir:'e'|'ne'|'nw'|'w'|'sw'|'se'}` — choose clear documented
   geometry; export board/cell helpers. State: `board` map/list, `turn`,
   `ejected:[a,b]`, `winner`, `lastMove`, `moveCount`. Renderer: hex board
   (SVG/CSS positioned), marbles, selectable group/destination or direction
   buttons, ejection counters, turn/status; fit mobile. AI: easy random;
   regular/pro push/ejection/center-control heuristic + shallow search.

4. **blokus** (2-seat) — 20×20 board; each seat has standard 21 polyomino
   pieces (1 mono, 1 domino, 2 tromino, 5 tetromino, 12 pentomino = 89 squares;
   export shapes); each player may rotate/reflect pieces. Placement: first piece
   for each player must cover their starting corner (seat 0 bottom-left, seat 1
   top-right; document coordinates); subsequent placements must touch at least
   one own piece by an edge and no opponent piece by an edge (diagonal corner
   touch allowed); no overlap. Players alternate; move `{pieceId, cells:[...],
   rotation?, flip?}` or `{pieceId, origin, orientation}` — emit exact legal
   moves from legalMoves. If no placement, player passes (`{type:'pass'}` only
   when no legal piece placement); game ends after two consecutive passes or
   both unable; score = total squares placed (document any bonus/penalty, keep
   simple; higher score wins, tie draw). State: `board` 20x20 null|0|1,
   `remaining[2][21]`/used piece ids, `turn`, `passes`, `scores`, `winner`,
   `lastMove`, `moveCount`. Performance: legalMoves must enumerate all legal
   placements efficiently (orientations cached; typical <150ms; renderer/AI
   reuse). Renderer: 20x20 board grid, piece tray with rotations/flip preview
   and placement ghost/selection via onSelect, pass button when needed, scores/
   turn/status; fit mobile (board + tray). AI: easy random legal placement;
   regular/pro maximize squares/corners/blocking opponent with budgeted search/
   heuristic.

5. **tsuro** (2-seat) — 6×6 board; each player has a pawn entering from a
   distinct start edge and a hand of 3 path tiles from a 35-tile Tsuro-style
   deck (each tile has 8 path endpoints paired across 4 lines; define 35
   deterministic tile definitions with rotations; no duplicates needed beyond
   tile ids). On turn place one tile from hand on an empty board cell connected
   to your pawn's current edge (first turn: any cell on your starting edge /
   connected to your start); orient it (`rotation:0..3`); then move your pawn
   along the path through the tile to its exit edge; if exit leaves board or
   enters a cell/edge with another pawn, that pawn(s) are eliminated (decide
   collision rule: both/all pawns on that path eliminated, or mover eliminated?
   Standard Tsuro: if a path leaves board, that pawn is eliminated; if pawns
   meet on a path both are eliminated — document clearly; for 2-seat keep
   simple: mover eliminated if exit off-board or collides with opponent pawn;
   collision may eliminate both -> draw). Each player draws a new tile after
   placement; if deck empty no draw. Game ends when one/both have no legal
   placement or pawn eliminated; last surviving pawn wins (both eliminated ->
   draw; both stalled -> compare? draw). State: `board` 6x6 tiles or null,
   `hands[2]` 3 tile ids, `deck`, `pawns:[{cell, edge}|null]` (or position
   representation), `turn`, `winner`, `lastMove`, `moveCount`. Renderer: 6x6
   board with drawn curved paths/rotations, pawns, hand tiles with rotate
   control, legal cell/orientation highlights, turn/status; fit mobile. AI:
   easy random legal; regular/pro prefer safe exits/progress/avoid collisions,
   budgeted.

### Batch B — social, dice, solo

6. **love-letter** (4-seat local AI) — standard 16-card Love Letter deck:
   Guard×5, Priest×2, Baron×2, Handmaid×2, Prince×2, King×1, Countess×1,
   Princess×1; 4 players; 1 card removed face-down; each player 1 card; on turn
   draw 1 (auto or move) and play one of 2 (Countess forced if King/Prince in
   hand). Card effects: Guard guess another active player's card -> eliminate;
   Priest peek another's hand (private info; could show private in state/log?
   simplify: reveal privately to actor via state.perk? Host-authoritative state
   has all hands; renderer/AI use only own/private info. Better define `peek`
   events stored with `seat` and renderer reveals only to that seat; server
   redaction should hide peeks from others—backend agent not in this sprint, so
   avoid leaking? State contains hands anyway for local-four; server redaction
   for Love Letter/Skull should be added by PM/backend later; include
   `privatePeeks` per seat and PM redaction handles. Or simplify Priest effect
   to "look at target's card"; AI uses own knowledge only; tests not peek); Baron
   compare hands -> lower discarded (tie nothing); Handmaid protect until next
   turn; Prince choose player (including self) discards hand and draws new
   (if Princess discarded -> eliminated); King swap hands; Countess no effect;
   Princess cannot be played (discard loses). Last active player wins round, or
   if deck exhausted highest hand wins (Princess > Countess etc; tie? active
   order or shared; document). Play match to 4 favor tokens (or 5) or single
   round? Use **first to 4 favor tokens** (configurable options.target default
   4) with round resets; state `tokens`, `round`, `winner` when token target
   reached; eliminated players still spectate round; next round starter rotates.
   Moves `{type:'play', card, target?}`, plus `{type:'choose', ...}` if needed for
   Baron/Prince? Avoid extra phases by resolving deterministic rules (Baron auto
   compares, Prince auto discards/draws, Guard guesses via target + guess).
   State hidden hands; renderer 4-seat table, own 2 cards (or 1 while waiting),
   opponent counts, discards/log, tokens, target picker, Guard guess picker;
   spectators public; AI easy random legal, regular/pro inference from public
   discards/log (never peek other hands).

7. **skull** (4-seat local AI) — 4 coasters each (1 skull, 3 roses) hidden;
   rounds; first to 2 points wins (or `options.target=2`); eliminated at 0
   coasters. Phases: `'place'|'bid'|'reveal'|'choose_loss'|'roundEnd'|'finished'`
   (design clean state machine). Placement: first player places 1 face-down;
   each other player in turn may place 1 or pass (once only? standard: each
   player may place one coaster on their first opportunity, or pass; after
   everyone has acted, if only one player placed, that player scores 1 point and
   round ends). Bidding: players bid increasing positives (>=1, higher than
   current) or pass; last remaining bidder becomes challenger. Reveal:
   challenger must reveal their own stack first; if skull appears before their
   bid, challenger loses a coaster of their choice from own stack (hidden again),
   round ends; if own stack all roses, challenger chooses another player's
   stack to reveal one coaster at a time; if enough roses reached, win point;
   if skull revealed in another stack, that stack's owner loses one coaster
   (owner/AI chooses which remaining coaster to discard), round ends. Discard
   selected hidden coaster from owner's remaining coasters (if all coasters
   gone player eliminated). Moves exact legal objects e.g. `{type:'place'}` (place
   next coaster), `{type:'pass'}`, `{type:'bid', amount}`, `{type:'reveal'}`?
   {type:'chooseStack', target}`, `{type:'discard', index}`. Renderer: 4-seat
   table, own coasters faces/stack, opponent stack counts/backs, bid display,
   action buttons/steppers, reveal animations/panels, points/coasters, log,
   spectators public; AI easy random legal, regular/pro bid/reveal heuristic
   using only own stack + public bid counts (never peek hidden coasters).

8. **farkle** (2-seat) — 6 dice; turn roll; after each roll choose scoring dice
   to keep and roll remaining dice or bank accumulated turn points. Scoring:
   single 1=100, single 5=50; three of a kind: 1s=1000, others=face*100; four of
   a kind=1000, five=2000, six=3000 (document; or triple+extra single for 1/5
   combinations standard; choose standard clean table and document); three
   pairs=1500, straight 1-6=1500, two triplets=2500; must have at least one
   scoring die to continue; if a roll has no scoring combination -> farkle, turn
   score lost, turn passes; if all dice score/kept, player may roll all six
   again; bank adds turn score to total and passes turn. First to target
   (default 10,000; options.target) wins immediately after bank. State:
   `dice` (6 rolled values), `held`/`kept` indices/dice, `rolls`/phase
   `'roll'|'choose'|'finished'`, `turnScore`, `scores:[a,b]`, `rngState`, `seed`,
   `winner`, `lastRoll`. Moves `{type:'roll', keep:[indices]}` (choose scoring
   subset of current roll to keep, then roll remaining) or `{type:'roll'}` when
   no dice currently held/start, and `{type:'bank'}`; design clear API where
   legalMoves reflects all valid keep subsets + bank; avoid 2^6 explosion
   (max 64 okay). Renderer: dice with pips, toggle/select scoring dice,
   Roll/Bank buttons, turn score/total/target, scoring guide; fit mobile. AI
   easy random scoring/bank; regular/pro expected-value hold/bank heuristic
   (budgeted), full AI games terminate.

9. **freecell** (solo) — standard 52-card FreeCell: 8 tableau columns (first 4
   7 cards, last 4 6 cards), 4 free cells, 4 foundations; all tableau cards
   face-up. Move single cards or valid descending alternating-color sequences
   between tableau columns; moves to free cell (one card), foundation (ace up
   by suit, build ascending), or tableau (descending alt color; empty column any
   card/sequence). Implement supermove capacity `(freeCells+1)*2^emptyCols` OR
   simplify single-card moves only? Prefer standard sequence move with capacity
   check (document) so playable; can implement move `{type:'move', from:{zone,
   pile, index?}, to:{zone, pile?}}`; legalMoves enumerates legal single-card
   and sequence moves. Win when all 52 cards on foundations. No lose state (can
   get stuck); include `{type:'newDeal'}`? Platform New game handles; if no legal
   moves and not won -> finished `winner:1`, `result:'stuck'`. Seeded deal;
   tests should include known seed and AI solver. State: tableau[8], freecells[4],
   foundations[4], turn:0, seed, moveCount, history? optional. Renderer: card
   table with free cells/foundations top, 8 columns, tap source/dest selection
   via onSelect/onMove, selectable legal cards/dests, turn/status/win; fit mobile
   with card fan/stacking. AI module: choose legal move (easy random; regular/
   pro depth/priority solver or known solution search budgeted; tests full/partial
   games).

10. **2048** (solo) — 4×4 board; start two tiles (2 or 4, seeded); move
    up/down/left/right slides/merges equal tiles once per move, adds new tile
    (2 90%/4 10% seeded) after valid move; score += merged values; win when 2048
    tile created (`winner:0`, `result:'won'`, maybe allow continue? end at win),
    game over when board full and no merges (`winner:1`, `result:'gameover'`).
    Moves `{type:'move', dir:'up'|'down'|'left'|'right'}`; legalMoves only dirs
    that change board. State `board` 4x4 numbers, `score`, `best?`, `seed`,
    `rngState`, `won`, `turn:0`, `moveCount`. Renderer: 4×4 tile grid with 2048
    colors, score/best, arrow buttons + keyboard arrows/swipe optional, status/
    win/gameover; fit mobile. AI: easy random legal; regular/pro expectimax/
    heuristic (empty cells, monotonicity, smoothness, max tile) budgeted; tests
    AI games terminate.

### Batch C — puzzles & words

11. **kenken** (solo) — KenKen/Calcudoku Latin-square arithmetic puzzle; default
    6×6 (options difficulty easy 4×4, regular 6×6, pro 6×6 harder or 8×8 if
    generation stays fast; document). Seeded generator must produce a valid
    Latin square + cages with +,−,×,÷ targets and a unique solution. State:
    `size`, `puzzle`/`givens?` (KenKen has no givens usually; cages plus optional
    single-cell clues), `cages:[{cells:[{r,c}], op, target}]` (single-cell cage
    target = value), `solution`, `board` NxN (0 blank), `turn:0`, `status`,
    `winner`, `result`, `seed`, `difficulty`, `moveCount`. Moves `{type:'set',
    r,c,value}` (value 1..N with row/col conflict check; cage validity checked
    when cage complete? allow conflict-free row/col; maybe reject completed cage
    wrong values? Better allow standard: set values non-conflicting row/col; mark
    completed cage arithmetic validity UI; applyMove validates row/col; solved
    when board equals solution; stuck if no legal moves and unsolved) and
    `{type:'clear', r,c}`. legalMoves enumerates valid sets + clears. Renderer:
    grid with cage outlines/labels top-left, number pad 1..N, erase, selected/
    peers, puzzle meta, win/stuck banner; fit mobile. AI: easy random legal;
    regular/pro solver using constraints/solution MRV; budgeted.

12. **spelling-bee** (solo) — 7 letters (6 outer + 1 center) seeded; valid words
    from `DICTIONARY` imported read-only from `./word-hunt.js` (3–8 letter
    uppercase; use words length >=4). A valid word must be in dictionary, use
    only the 7 letters (reuse allowed), include center letter; pangram uses all
    7 letters (bonus +7). Scoring: 4 letters=1, 5=2, 6=3, 7=5, 8=7 (+7 pangram);
    document (or standard 1/1/2/3/5 etc choose clean). State: `letters` 7 (index
    0/center separate `center`), `center`, `found:[{word,points,pangram}]`,
    `possibleCount` (not words list in state? compute legalMoves from dictionary;
    can store count/total), `score`, `maxScore`, `rank`/progress, `status`,
    `winner`, `result` (`'cleared'|'ended'`), `seed`, `moveCount`. Moves:
    `{type:'word', word}` (uppercase) for each valid unfound word from
    `legalMoves`; `{type:'giveUp'}` allowed while playing; found all words ->
    finished winner 0 result cleared; giveUp -> finished winner 1 result ended.
    `legalMoves` returns all unfound valid words plus giveUp (order deterministic).
    Renderer: honeycomb 7 letters (center highlighted), shuffle button (local
    reorder only), input field + Submit, found words grouped by length, score/
    rank/progress, End puzzle button, win/ended banner; fit mobile; validate
    typed word against legalMoves and show brief inline error. AI: choose legal
    word (easy shortest/random; regular/pro longest/pangram; never giveUp if words
    remain).

## Testing expectations
- Engine tests: seed determinism, legal move shapes, illegal/out-of-turn/
  finished errors, core rule edge cases, full games (scripted or AI loop),
  immutability/JSON round-trip.
- AI tests: never throws; returned move deep-equals a legal move at all levels;
  AI games terminate; latency sanity; difficulty sanity where feasible.
- Renderer/art: node --check; DOM shim or headless browser smoke of key phases
  (playing, finished, spectator, hidden info, clicks emit exact legal moves);
  CSS scoped/balanced; art valid XML no NaN/undefined; responsive fit.
- Guide snippet tests: exact id, schema, char limits, plain text, family/mode.
