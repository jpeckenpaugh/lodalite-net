# 10-game expansion — Sprint 3 contract

Each game subagent owns EXACTLY these files (create/overwrite):
- `js/games/<id>.js` (+ `tests/games/<id>.test.js`)
- `js/ai/<id>.js` (+ `tests/ai/<id>.test.js`)
- `js/renderers/<id>.js`
- `js/art/<id>.js`
- `css/games/<id>.css`

Do not edit any other file (no `shared/`, `table.js`, `table-render.js`, `lobby.js`,
`ai/index.js`, `games/index.js`, `art.js`, HTML, other games, or `word-hunt.js`).
PM handles registry/lobby/art/AI wiring and browser smoke tests. Do not commit or
push. Node is ESM (`"type":"module"`), no external dependencies. Node 26 is
available. Tests run: `node --test tests/games/<id>.test.js tests/ai/<id>.test.js`.

IDs: `go`, `ludo`, `pentago`, `quoridor`, `set`, `peg-solitaire`, `sudoku`,
`hive`, `word-duel`, `coup`.

Existing helpers:
- `shared/opponents.js` exports `getOpponents(gameId)` → 3 recurring opponents
  (`name`, `avatar`, `difficulty`, `accent`) and `AI_DIFFICULTY_LABELS`.
- `js/games/word-hunt.js` exports `DICTIONARY` (frozen array of ~4,600 common
  uppercase English words, 3–8 letters). `word-duel` may import and reuse it.

## Shared platform facts

Every engine (`js/games/<id>.js`) is pure, DOM-free, JSON-serializable (no
functions/Map/Set/undefined-only fields), never mutates input state, and throws
a clear `Error` on illegal move, wrong seat, or finished state:

```js
export const <camelName> = {
  id: '<id>', name: '<Display Name>',
  createState(round = 1, options = {}) -> state,
  legalMoves(state) -> move[],          // [] when finished
  applyMove(state, move, seatIndex) -> newState
};
export default <camelName>;
```

State always has `game`, `turn` (0|1 or 0..3 or 0 solo), `status:'playing'|'finished'`,
`winner: null|0|1`, `round`, `winnerLabel?`, `moveCount`, plus game fields.
`applyMove` validates `seatIndex === state.turn` and legality, rejects finished
games, increments `moveCount`, and returns JSON-round-trip-safe state.

Seat modes:
- **2-seat games** (`go`, `pentago`, `quoridor`, `set`, `hive`, `word-duel`) use
  the existing host-authoritative table: seat 0 = host/South, seat 1 =
  guest/AI. Seat 0 moves first unless stated. Renderers show the viewer's own
  hidden info only (`mySeat === 0` or `1`); spectators (`mySeat === null`) get
  public-only info and no controls.
- **4-seat local-AI games** (`ludo`, `coup`): seat 0 = human host (South), seats
  1/2/3 = AI opponents from `getOpponents(gameId)` (West/North/East, ordered
  easy/regular/pro). `state.turn` is 0..3 and the host browser runs AI seats.
  `winner` is 0 if the human wins else 1; set `winnerLabel` to a readable label
  (seat/opponent name) for results. Renderers show only seat 0's private info;
  opponents show hidden backs/counts; spectators see public-only info.
- **Solo games** (`peg-solitaire`, `sudoku`): seats 1, only seat 0 exists,
  `turn` stays 0, `mySeat` is 0 for the player and `null` for spectators.
  `winner: 0` for success/win, `winner: 1` with `result:'stuck'|'lost'` for
  failure; `winnerLabel` optional.

Randomness must be deterministic given a seed stored in
`state.seed`/`rngState` (shuffle/dice/deals/generation/AI simulations).
`createState(round, options)` may default a random numeric seed; tests pass
`{seed}`. AI may use Math.random only for tie-breaks/fallback.

### AI contract

```js
export function chooseMove(engine, state, level, seat, legal) -> legal move | null
export default chooseMove;
```
`level` is `'easy'|'regular'|'pro'`; `legal` is `engine.legalMoves(state)`.
Never throw on normal states; return an exact object from `legal` (validate
membership; fall back to a random legal move). Easy: loose/random with mistakes.
Regular: sensible tactics. Pro: stronger search/heuristic. Typical latency
<150ms. Sole games still need a working AI module + tests.

### Renderer contract

```js
export function render(boardEl, options) { ... }
export default render;
```
`options` = `{ state, interactive, legalMoves, selectedFrom, mySeat, onMove, onSelect }`.
- `boardEl` is the full stage. Set `boardEl.className = 't-board game-<id>'`,
  clear with `replaceChildren()`, build DOM via `createElement`/`textContent`
  (escape dynamic text), attach fresh listeners each render.
- Re-render fully from state/legalMoves/selectedFrom. Use
  `onMove(exactLegalMoveObject)` with an object from `legalMoves`; for two-step
  selection use `onSelect(value)` and `onSelect(null)` to clear. No timers or
  network; no reliance on DOM state across renders.
- `interactive` is true only when the human may act now. Disable controls for
  spectators and non-turn states. `mySeat` is 0/1 (or null spectator); for
  4-seat games only seat 0 is human.
- Show turn/status/score/winner inside the renderer. Must fit `boardEl` with no
  document scroll at 320x568, 390x844, 844x390, 768x1024, 1024x768, 1366x768,
  1920x1080. All CSS scoped under `.game-<id>` / `.t-board.game-<id>`, using
  container queries/percentages; readable/tappable on mobile. No external assets.
  You may use Playwright (installed) for headless layout checks, but do not
  edit shared test files; put temp scripts outside the repo.

### Art contract

```js
export const art = '<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">...</svg>';
export const mini = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">...</svg>';
```
Distinct, recognizable inline SVG in the Lodalite dark/teal/gold gem palette.
Validate that neither string contains `NaN`/`undefined` or invalid XML.

## Brand-new/important rule details

### Batch A

1. **pentago** (2-seat) — 6x6 board, 36 marbles. On a turn: place your marble in
   an empty cell, then rotate one of four 3x3 quadrants 90° clockwise or
   counter-clockwise. Phases `'place'` then `'rotate'`; `state.turn` stays the
   same until rotation completes. Moves `{type:'place', r, c}` and
   `{type:'rotate', quadrant:0..3, dir:'cw'|'ccw'}` (quadrant 0=top-left,
   1=top-right, 2=bottom-left, 3=bottom-right). After rotation, check five in a
   row (any 5 consecutive horizontal/vertical/diagonal): if the mover has five,
   mover wins; else if opponent has five (created by the rotation), opponent
   wins; else switch turn. Full board with no five = draw `winner:null`. State:
   `board` 6x6 (null|0|1), `phase`, `turn`, `winner`, `winningLine`,
   `lastMove`, `moveCount`, `seed`. Renderer: 6x6 grid with distinct marbles,
   phase/status, quadrant rotate controls with cw/ccw buttons, winning line
   highlight, spectator safety. AI: easy random; regular immediate win/block
   heuristics; pro alpha-beta/minimax depth ~2–4 budgeted (handle place then
   rotate as two plies).

2. **quoridor** (2-seat) — 9x9 cells, two pawns start at (8,4) seat 0 and (0,4)
   seat 1; seat 0 moves first toward row 0, seat 1 toward row 8. Each has 10
   walls. Pawn move: one orthogonal step to an empty cell, or jump over the
   adjacent opponent pawn (straight jump to cell beyond if empty; if blocked by
   board edge/wall, diagonal side-step options per standard Quoridor rules —
   implement a clear, documented legal move set). Wall placement: `{type:'wall',
   r, c, orientation:'h'|'v'}` where `r,c` is the top-left grid vertex 0..7 and
   a wall spans two cell edges; walls may not overlap/cross existing walls or
   leave either player with no path to their goal row (BFS check). Moves
   `{type:'move', to:{r,c}}` and `{type:'wall', r, c, orientation}`. State:
   `pawns:[{r,c},{r,c}]`, `walls` (array of placed walls), `wallsLeft:[10,10]`,
   `turn`, `winner`, `winningPath?`, `lastMove`, `moveCount`. Reaching the far
   row wins immediately. Renderer: 9x9 board with cells, pawns, wall slots
   (click a wall slot + orientation or explicit wall-placement mode), walls
   drawn as bars, wall counts, turn/status; fit mobile. AI: easy random legal;
   regular/pro BFS shortest-path distance + wall heuristic / shallow minimax,
   always preserve paths.

3. **set** (2-seat) — shared 12-card board (grows by 3 if no set), deck of 81
   unique cards with 4 attributes × 3 values (number, color, shade, shape),
   all combinations; card ids can encode `(a,b,c,d)` or index 0..80. Each card
   as `{id, number, color, shade, shape}` (each 0..2) or exported helper. A set
   = 3 cards where for each attribute all three values are the same or all
   different. Initial board 12 cards; if no set exists, add 3 more while deck
   allows (repeat as needed). On a turn the player picks a valid set:
   `{type:'set', cards:[id,id,id]}`. Remove the 3, score +1 for the player, draw
   3 replacements if available; if still no set and deck >=3, add 3; if no set
   and deck <3, finish. If deck empties and no set remains, finish. Also if no
   legal move and deck has <3, finish. Higher score wins (tie -> `winner:null`).
   State: `board` (card ids or cards), `deck` (remaining ids/cards, hidden
   order), `scores:[a,b]`, `turn`, `status`, `winner`, `winnerLabel`, `seed`,
   `found`/`lastSet`, `moveCount`. `legalMoves` returns all valid set moves on
   the current board (must be non-empty while playing; if none, engine should
   have already refilled or finished). Renderer: 3×4 grid of cards with clear
   number/color/shade/shape visuals; select 3 cards then submit (or auto-submit
   on third if unambiguous), legal set hint optional, deck count, scores,
   turn/status. AI: easy random legal set; regular prefer sets with rarer
   features; pro may choose sets that minimize opponent options (budgeted).
   Full AI games must terminate.

4. **peg-solitaire** (solo, seats 1) — standard English 33-hole cross board
   (7x7 grid with corners removed; export hole coordinates or fixed 33-hole
   list). Start with every hole occupied except the center (one empty). Move:
   jump an orthogonally adjacent peg over it into the empty hole 2 steps away,
   removing the jumped peg. Move `{from, to}` (hole ids or `{r,c}` — export
   mapping; be consistent). State: `pegs`/`holes` (33 booleans or null|peg),
   `centerEmpty`/`initialCenter`, `turn:0`, `status`, `winner`, `result`
   (`'cleared'` when exactly 1 peg remains; `'stuck'` when >1 peg and no legal
   jumps), `winnerLabel`, `moveCount`, `history?` optional. `legalMoves` returns
   all jumps. Renderer: cross board with 33 holes, pegs, selectable source and
   legal destinations, remaining peg count, goal text, win/stuck banner, New
   game handled by platform. AI (required + tested): picks a legal jump (easy
   random, regular/pro prefer center finish/fewer remaining/solve-seeking
   heuristic; budgeted).

5. **sudoku** (solo, seats 1) — 9x9 standard Sudoku, generated from a seed with
   a guaranteed unique solution; default difficulty `'regular'` (options
   `difficulty:'easy'|'regular'|'pro'` may alter clue count). State includes
   `puzzle`/`givens` (9x9 numbers 0 for blank), `board` (current 9x9 numbers),
   `solution` (9x9), `turn:0`, `status`, `winner`, `result`
   (`'solved'|'stuck'`), `winnerLabel`, `seed`, `difficulty`, `moveCount`,
   `selected?` optional. Moves: `{type:'set', r, c, value}` where value 1..9
   does not conflict with row/col/box of current board (legalMoves enumerates
   valid placements on non-given empty cells; you may also allow
   `{type:'clear', r, c}` to erase a non-given entry — document and include in
   legalMoves when applicable). `applyMove` validates givens cannot be
   overwritten, finished rejection, conflicts. Solved when board equals
   solution (winner 0, `result:'solved'`); if no legal moves remain and not
   solved, finish `winner:1`, `result:'stuck'`. Renderer: 9x9 grid with 3x3 box
   borders, givens vs user entries styling, selected cell, number pad 1–9 +
   erase, conflicts/valid hints optional, difficulty/status/win banner,
   spectator view. AI (required + tested): choose legal move (easy random legal
   / may make mistakes; regular/pro solver using constraints/solution; fast).

### Batch B

6. **go** (2-seat) — 9x9 Go, seat 0 black first, seat 1 white; komi 5.5 for
   white. Moves `{type:'place', r, c}` or `{type:'pass'}`. Standard placement:
   empty intersection; remove any adjacent opponent groups with no liberties;
   then own group must have at least one liberty (suicide illegal unless it
   captures); simple ko forbids recreating the immediately previous board
   position (store e.g. `koPoint` or previous board hash). Two consecutive
   passes end the game. Score by area scoring: stones on board + empty points
   surrounded only by one color; add komi to white; higher total wins (no ties
   with .5), `winner` 0/1, `winnerLabel` `'Black'|'White'`. State: `board` 9x9
   (null|0|1), `turn`, `passes`/`lastPass`, `captures:[b,w]`, `ko` info,
   `scores?`/`result` with territory breakdown, `status`, `winner`,
   `winnerLabel`, `lastMove`, `moveCount`, `seed` not needed. `legalMoves`
   returns every legal place move plus pass while playing (pass always legal;
   if a pass ends game it is legal then transitions to finished). Renderer:
   9x9 board with grid/stars, stones (last move marker), legal hover/click,
   pass button, captures/komi/territory score breakdown, turn/winner; choose
   clear interaction (single tap place or select+place) and fit mobile.
   AI: easy random legal (avoid filling own eyes roughly); regular/pro
   heuristic (liberties, atari, captures, connectivity/territory, center
   influence) plus light playout/search with strict time budget (<150ms
   typical), must pass when appropriate and finish AI-vs-AI games.

7. **ludo** (4-seat local AI, seats 0..3) — classic Ludo; seat 0 human
   South, 1 West, 2 North, 3 East. 4 tokens each. 52-cell main ring + 5-cell
   home column + home. Roll a 6 to move a token from base to its start cell;
   exact count to enter home; overshoot not allowed. Capturing an opponent on
   non-safe squares sends it back to base. Safe squares = the four start cells
   plus star/safe cells (document exact indices); no captures on safe squares.
   Rolling a 6 grants another roll; capturing or sending a token home also
   grants an extra roll (document; optionally 3 consecutive sixes forfeits
   turn). If no legal token moves after a roll, pass turn. State phases
   `'roll'|'move'|'finished'`; moves `{type:'roll'}` and `{type:'move',
   token:0..3}` (after roll, legalMoves lists each movable token; if none,
   applying roll auto-advances turn, or include a `pass`/auto behavior —
   document clearly). Seeded dice via `seed`/`rngState`, `dice`, `lastRoll`.
   First seat to bring all 4 tokens home wins; `winner:0` if seat 0 else 1;
   `winnerLabel` human-readable seat/AI name. Renderer: cross/ring board with
   4 color homes, 52-cell track + home columns/triangles, tokens (stack/offset
   when shared), dice with pips, roll button, movable token highlights, turn
   and standings, spectators see public board; no document scroll. AI: easy
   random legal; regular/pro prioritize entering home, captures, leaving base,
   avoiding capture, blocking. AI must finish games (add max-roll/draw safeguard
   if needed, but normal play should end).

8. **hive** (2-seat) — base Hive (no expansions): each player has 11 tiles:
   1 Queen Bee, 2 Spiders, 2 Beetles, 3 Grasshoppers, 3 Soldier Ants. Hex grid
   (axial coordinates `{q,r}`; export helpers/neighbors). Alternating turns:
   first move each player places a tile adjacent to an opponent tile (first
   player places anywhere); the queen must be placed by the player's 4th
   placement. Tiles move by their ability: Queen 1 step; Beetle 1 step (can
   climb onto/over tiles, stacks supported in state); Grasshopper jumps in a
   straight line over a contiguous line of tiles to the first empty hex;
   Spider exactly 3 steps; Soldier Ant any number of steps around the perimeter
   through empty adjacent cells. One-Hive rule: moving a tile may not disconnect
   the hive; slipped/placed tiles must maintain adjacency as standard; moving
   onto occupied hex only for Beetle. Win: a player whose queen is completely
   surrounded (all 6 neighbors occupied) at end of a turn loses (opponent wins).
   Moves: `{type:'place', tileId/kind, to:{q,r}}` and `{type:'move', tileId,
   to:{q,r}}`; legalMoves must emit exact choices. State: `board` (list/map of
   tiles with `{id, kind, seat, q, r, stack?}`), `hands` (remaining tiles per
   seat), `turn`, `queenPlaced`, `status`, `winner`, `winnerLabel`, `moveCount`,
   `lastMove`. Renderer: hex board (SVG or CSS-positioned hex cells), colored
   tiles with simple icons/letters/glyphs for the 5 kinds, hand/tray, legal
   destination highlights, select/move or click-to-place, queen-surrounded
   warning, turn/status. AI: easy random; regular/pro tactical (defend/attack
   queen, mobility, ant/spider/hopper positioning), budgeted. Full AI games
   should terminate (add ply cap draw e.g. 200 moves without capture/queen
   surround if needed, document).

9. **word-duel** (2-seat, hidden racks) — Scrabble-style crossword duel.
   Reuse `DICTIONARY` from `./word-hunt.js` (3–8 letter uppercase words; use
   only these as valid words). 15x15 board, standard letter values (A1,B3,C3,
   D2,E1,F4,G2,H4,I1,J8,K5,L1,M3,N1,O1,P3,Q10,R1,S1,T1,U1,V4,W4,X8,Y4,Z10),
   tile counts (document; blanks optional — if omitted use 98 letter tiles, or
   include 2 blanks; keep it clear), each player draws a rack of 7 tiles
   (hidden from opponent). Moves: `{type:'play', placements:[{r,c,letter,
   tileId?}], ...}` (all placements on a single line forming words with any
   existing adjacent tiles); first move must cover center (7,7); subsequent
   moves must connect to at least one existing tile; all newly formed words
   (horizontal/vertical runs length >=2; require each resulting word to be in
   DICTIONARY — since dictionary starts at 3 letters, require length >=3 for
   scored words or allow 2-letter? document) must be valid; tiles must come from
   current rack. Scoring: sum letter values × premium multipliers (standard
   Scrabble premium squares recommended; double/triple letter/word + center
   double; +50 bingo for playing 7 tiles), document exact layout; also allow
   `{type:'pass'}`. After play, draw back to 7 from bag. Game ends when bag
   empty and (a player uses all rack tiles after playing, or two consecutive
   passes, or no legal moves remain); higher score wins, tie `winner:null`.
   `legalMoves` must enumerate every valid play (all placements for current
   rack + board; use trie/prefix pruning; keep typical call reasonable, and
   ensure every move the renderer/AI constructs is included). Also include
   pass when appropriate or always legal (document). State: `board` 15x15
   (`null` or `{letter, seat, blank?}`), `racks` (2 arrays of tile objects/ids
   — hidden info), `bag`, `scores`, `turn`, `status`, `winner`, `winnerLabel`,
   `passes`, `seed`, `lastMove`, `moveCount`, `bingoCount`. Renderer: 15x15
   board with premium colors, placed tiles, current player's rack, click/tap to
   stage tiles on board (select rack tile then board cell, undo staged),
   submit + pass buttons, scores/turn/bag/status; hide opponent rack (show
   count); spectators see no racks; fit 15x15 within mobile viewport (use
   compact board + scroll/zoom-free layout). AI: easy random/weak legal move;
   regular/pro prefer high score/blocking, budgeted; return exact legal move.

10. **coup** (4-seat local AI, seats 0..3) — standard Coup base game with 15
    cards (3 each Duke, Assassin, Captain, Ambassador, Contessa); each player
    starts with 2 hidden influence cards and 2 coins. Turn actions: Income
    (+1 coin); Foreign Aid (+2 coins, may be blocked by Duke); Coup (pay 7,
    target loses 1 influence; mandatory at 10+ coins if you implement that);
    Duke/Tax (+3 coins, may be challenged); Assassin (pay 3, target loses 1
    influence, may be challenged; target may block with Contessa); Captain
    (steal up to 2 coins from target, may be challenged; target may block with
    Captain or Ambassador); Ambassador (draw 2, choose 2 of 4 to keep, may be
    challenged). Any claim can be challenged by other players within the
    reaction window; challenger/defender lose influence based on whether the
    claim was true (reveal challenged card then reshuffle/replace as standard).
    Block windows and challenge-block windows must be explicit in state/legal
    moves. Losing an influence: player chooses which card to reveal/discard
    (if AI, AI chooses). Eliminated players are skipped. Last player with
    influence wins; `winner:0` if human (seat 0) wins else 1; `winnerLabel`
    seat/opponent name. Design a clean explicit state machine/phases (action →
    challenge window → block window → block challenge window → resolution →
    lose influence/exchange choice → next turn) with moves like `{type:'action',
    action, target?}`, `{type:'challenge'|'pass'}`, `{type:'block', role}`,
    `{type:'lose', cardIndex}`, `{type:'exchange', keep:[...]}` — document your
    exact API. `state.turn` must always be the seat expected to act/reveal so
    the platform schedules AI correctly; add a purchase/action log for UI.
    State hides information only in renderer: all hands live in state but the
    renderer reveals only seat 0's active cards (opponent cards show backs and
    revealed/discarded history); spectators see hidden info hidden + public
    log. Renderer: 4-seat table (human South, AI W/N/E), each player's coins,
    influence card backs/faces, eliminated state, current actor/target
    highlighting, action buttons (Income/Foreign Aid/Tax/Steal/Assassinate/
    Exchange/Coup with target picker), challenge/pass/block prompts, influence
    loss picker, exchange picker, log, winner banner; fit mobile + landscape.
    AI: easy random legal; regular/pro evaluate claims/challenges/actions with
    base probabilities and visible info (must use only own hand + public log,
    though state contains all hands — avoid peeking in AI logic), budgeted.
    Full AI games must terminate; test complete games and all branch types.

## Testing expectations
- Engine: seed determinism, legal move shapes, illegal/out-of-turn/finished
  errors, core rule edge cases, complete games (AI/scripted), immutability and
  JSON round-trip.
- AI: never throws; returned move deep-equals one of `legal` for all levels;
  full AI-driven games terminate; latency sanity; difficulty sanity where
  feasible.
- Renderer/art: `node --check`; DOM-shim or headless renderer smoke for key
  phases (playing, finished, spectator, hidden info, clicks emit exact legal
  moves); CSS balanced and scoped; art strings free of `NaN`/`undefined`.
