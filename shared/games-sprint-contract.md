# 10-game expansion contract

Each game subagent owns EXACTLY:
- `js/games/<id>.js` (+ `tests/games/<id>.test.js`)
- `js/ai/<id>.js` (+ `tests/ai/<id>.test.js`)
- `js/renderers/<id>.js`
- `js/art/<id>.js`
- `css/games/<id>.css`

Do not edit any other file (no shared/, table.js, table-render.js, lobby.js, app.js, ai/index.js, games/index.js, art.js, HTML, other games). PM integrates registry/lobby/art/AI wiring. Do not commit/push. Node is ESM (`"type":"module"`), no dependencies. Tests run:
`node --test tests/games/<id>.test.js` and `node --test tests/ai/<id>.test.js`.

## Shared platform facts

IDs: `hearts`, `gin-rummy`, `crazy-eights`, `backgammon`, `reversi`, `nine-mens-morris`,
`dots-and-boxes`, `battleship`, `liars-dice`, `word-hunt`.

2-seat games (`gin-rummy`, `backgammon`, `reversi`, `nine-mens-morris`,
`dots-and-boxes`, `battleship`, `word-hunt`) use the existing host-authoritative
table + AI seats/spectators (seats 0=host/South, 1=guest/AI). 4-seat games
(`hearts`, `crazy-eights`, `liars-dice`) are single-player local-AI tables:
seat 0 = human host (South), seats 1/2/3 = recurring AI opponents
(easy/regular/pro from `shared/opponents.js`), with spectators; state.turn is 0..3
and the host browser runs AI turns. Renderers should only show the human hand
(seat 0) for these, with opponents' hands hidden/counts.

Every engine (`js/games/<id>.js`) is pure, DOM-free, JSON-serializable, never
mutates state, throws clear Error on illegal move:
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
`winner: null|0|1`, `round`, `winnerLabel?` (optional string for spectator results;
for local 4-seat games use winner 0 if human host wins else 1, and winnerLabel =
display name e.g. 'South'/'West'/'North'/'East' or opponent name), `moveCount`.
`applyMove` validates seatIndex === state.turn and legality; finished games reject.
For local 4-seat games set `winner` 0 if seat0 wins else 1; `winnerLabel` should be
a human-readable winner (e.g. `'South'` or AI name) for the generic results modal.
Moves must be matched by TableView via stable JSON stringify, so return plain
objects and reuse exact legal move objects (renderer/AI pass moves from
`legalMoves(state)`).

Randomness must be deterministic given a seed stored in state/options when feasible
(shuffle/dice/AI simulations); createState can default random seed.

AI (`js/ai/<id>.js`):
```js
export function chooseMove(engine, state, level, seat, legal) -> legal move | null
export default chooseMove;
```
`level` is `'easy'|'regular'|'pro'`; `legal` is engine.legalMoves(state) (already
current turn). Must never throw, must return one of the legal move objects, fallback
random legal. Easy: loose/random with occasional mistakes; Regular: sensible
tactics; Pro: stronger search/heuristic/deductions. Keep typical latency <150ms
(chess-like searches budgeted). Use Math.random for tie-breaks (tests can stub).

Renderer (`js/renderers/<id>.js`):
```js
export function render(boardEl, options) { ... }
export default render;
```
`options`: `{ state, interactive, legalMoves, selectedFrom, mySeat, onMove, onSelect }`.
- `boardEl` is the table stage's board surface; for new games the platform hides
  the default seat/turn topline and gives the renderer essentially the full stage
  area (`boardEl` sized ~ available width/height; use CSS container queries cqw/cqh
  or percentages). Renderer sets `boardEl.className = 't-board game-<id>'`, clears via
  `boardEl.replaceChildren()`, builds DOM with textContent/createElement (escape any
  dynamic text), and attaches listeners. Whole board/game UI must fit inside
  `boardEl` with no document scroll at 320x568, 390x844, 844x390, 768x1024, 1024x768,
  1366x768, 1920x1080; use responsive CSS in `css/games/<id>.css` (all selectors
  scoped under `.game-<id>` / `.t-board.game-<id>`). Cards/tiles must be readable
  and tappable on mobile.
- `interactive` is true only for the human whose turn it is (playing). Use
  `legalMoves` to enable/disable controls; clicking must call `onMove(move)` with an
  exact legal move object. For source/destination selection, call
  `onSelect(value)` (array/string/null; platform re-renders with `selectedFrom`);
  clear via `onSelect(null)` when appropriate. Do not rely on DOM state surviving
  re-renders; render completely from state/legalMoves/selectedFrom each call. Avoid
  timers/network. Show clear turn/status/score/winner info inside renderer (topline
  hidden); spectators (`mySeat=null`) see public info, controls disabled.
- For local 4-seat games show all 4 seats using `getOpponents(gameId)` from
  `shared/opponents.js` (seat 1..3 = opponents[0..2]) and human name omitted/you
  label; hide other hands/private info.

Art (`js/art/<id>.js`): `export const art = '<svg viewBox="0 0 96 96">...</svg>';
export const mini = '<svg viewBox="0 0 64 64">...</svg>';` inline, distinct,
recognizable, no external assets; style matching existing Lodalite dark/gem/teal/gold
palette.

## Batch 1 (2-seat standard tables)

1. **reversi** — 8x8 Othello/Reversi; seat 0 moves first. `board` 8x8 null|0|1;
   initial center discs seat0 at (3,3),(4,4), seat1 at (3,4),(4,3). Move
   `{r,c}`; flips all bracketed opponent lines in 8 directions; must flip >=1;
   auto-pass if next player has no legal moves (state.passed count / skip turn);
   finish when both have no moves; winner higher disc count or null draw; state
   has scores [a,b], lastMove, passed. Renderer: 8x8 board, discs, legal move hints,
   scores/turn; click legal square -> onMove. AI: easy random legal; regular
   greedy + corner/edge weights; pro minimax/alpha-beta depth ~2-4 with positional
   weights (corners/mobility/frontier), time budget.
2. **nine-mens-morris** — 24-point standard mill board (7x7 coordinate grid; export
   points/adjacency or helper); seat0 first. State board[24] null|0|1, handsToPlace
   [9,9], phase 'placing'|'moving'|'removing', turn, winner, lastMove; moves
   `{type:'place', point}`, `{type:'move', from, to}`, `{type:'remove', point}`.
   Forms mill (3 along line) -> phase removing with legal remove points (opponent
   stones not in a mill if any exist, else any); after remove, turn switches.
   Movement to adjacent empty point; flying when player has exactly 3 stones
   (any empty point). Player loses when reduced to <3 stones or (during
   moving/flying) no legal move. No draw/repetition needed (maybe 100 plies draw).
   Renderer: morris lines/points, stones, highlights places/sources/dests/removable,
   click selection via onSelect (or direct onMove for placements/removals).
   AI: easy random; regular greedy mill/block; pro minimax/alpha-beta depth 2-4
   with material/mobility/mill threat eval.
3. **backgammon** — standard 1-24 points, 15 checkers each; seat0 moves toward
   point 1 (or define exported orientation clearly in state/docs), seat1 toward 24;
   state points representation documented by engine helper; bar[0/1], off[0/1],
   dice (two 1-6; doubles four moves), turn, phase 'roll'|'move'|'finished', winner.
   Actions `{type:'roll'}` and `{type:'move', from, to, die}` (from can be 'bar',
   to 'off'); enforce entry from bar, hitting blot to bar, bear-off only when all
   checkers in home, exact die usage, doubles 4 moves, auto-advance turn when no
   legal moves; winner when all 15 off. Renderer: board triangles/points, checkers,
   bar/off trays, dice, roll button, legal source/dest highlighting, click move;
   fit mobile portrait/landscape. AI: easy random legal; regular/ pro heuristic
   move ordering/eval (blots, points, bearing off, race); no doubles cube.
4. **dots-and-boxes** — 4x4 boxes (5x5 dots) default; seat0 first. Edges horizontal
   H[5][4] and vertical V[4][5] booleans; boxOwner[4][4] null|0|1; scores [a,b];
   turn; move `{orientation:'h'|'v', r, c}`; closing box(es) awards box + same player
   moves again; all edges drawn -> finished winner higher boxes or null draw. Export
   grid constants/helpers. Renderer: dots + clickable edge buttons (enough hit area),
   box initials/colors, scores/turn. AI: easy random; regular avoid giving boxes /
   take available boxes; pro chain/parity heuristic + minimax/search late game.
5. **word-hunt** — 2-seat turn-based word hunt on shared 4x4 letter grid; embedded
   dictionary of common English words 3-8 letters (>=600 words; no external files/
   fetch); seed generates grid containing several words (Boggle adjacency: 8
   neighbors, no cell reuse within a word; paths hidden). Moves
   `{type:'word', word}` (uppercase) from legalMoves; legalMoves returns all
   unfound valid words currently on grid; scoring length: 3->1, 4->2, 5->3, 6->5,
   7+->7 (export helper); found list `{word,seat,points}`; scores [a,b]; turn
   alternates after found word; end when no legal words remain OR max 24 moves;
   winner higher score (draw null). State includes grid, found, scores, turn,
   status, winner, winnerLabel, movesLeft/moveCount (no dictionary embedded in
   state). Renderer: grid, scores/turn, found list, text input + submit button for
   human; validate typed word against legalMoves (show brief inline error if not
   legal), call onMove with exact legal move; autofocus not required. AI: pick from
   legal based on level (easy short/random; regular/pro longest/high value with
   slight randomness). Performance legalMoves should be <100ms.

## Batch 2 (2-seat hidden-ish + local 4-seat)

6. **gin-rummy** (2-seat) — 52-card deck strings/ids; 10 cards each, stock/discard;
   phases draw -> discard (draw stock or discard top; discard one); simple meld
   validation (sets/ runs 3+; export helpers); knock when deadwood <=10 (reveal;
   score deadwood difference + 25 gin bonus if 0; no layoff or simple layoff
   documented); stock exhaustion draw; single-hand game (winner 0/1, no multi-round
   target needed); renderer shows your hand (seat0 for host, seat1 for guest; hide
   opponent hand), stock/discard piles, buttons draw/knock, click discard; AI
   evaluates melds/deadwood/discard risk; use legalMoves actions
   `{type:'drawStock'}`, `{type:'drawDiscard'}`, `{type:'discard', card}`,
   `{type:'knock'}`.
7. **battleship** (2-seat) — 10x10 grids, ships sizes [5,4,3,3,2] auto-placed
   randomly (seeded) at createState; phases playing; turn alternates; move
   `{type:'fire', r, c}`; track shots per player, hits/sunk status; winner when all
   opponent ship cells hit; state includes own/opponent boards and ship metadata
   (renderer hides opponent ship locations/ships, shows hits/misses/sunk); renderer
   two grids (your fleet + enemy waters, enemy active clickable when interactive),
   fleets remaining; AI easy random; regular hunt/target; pro hunt/target with
   parity + sunk awareness.
8. **hearts** (4-seat local AI, seats 0..3; seat0 human host, 1..3 AI opponents
   easy/regular/pro) — standard 52-card Hearts: 13 cards each; passing phase each
   hand rotating left/right/across/hold (implement actions as sequential card
   selections `{type:'passCard', card}` up to 3 + `{type:'confirmPass'}`; or clear
   legal moves UI-friendly), then trick play; follow suit; no hearts/queen of
   spades on first trick (unless only suited cards); hearts broken rule; trick
   winner leads; score +1/heart, +13 Q♠; shooting the moon (take all 13 hearts+Q ->
   either 0 and others +26 or subtract 26; choose standard +26 to others, document);
   game to target 100 (or finish one hand? use target 50 for faster games, show
   target) -> winner 0 if human/south has lowest score else 1; winnerLabel
   'South'/'West'/'North'/'East'; lastHand/lastTrick summaries; renderer 4-seat
   table, human hand, passes/trick/score/hearts broken/pass indicator, prompt to
   pass 3 cards/trick play; AI easy/regular/pro play and passing heuristics.
9. **crazy-eights** (4-seat local AI) — 52-card deck, 5 cards each + draw pile +
   discard; match suit or rank; 8 is wild -> state phase 'chooseSuit' or action
   `{type:'play', card, suit?}` / chooseSuit move; if player cannot play: draw one
   (`{type:'draw'}`); after draw if playable may play else `{type:'pass'}`; empty
   hand wins (winner 0 if host else 1, winnerLabel seat names); renderer 4 seats,
   human hand, discard/draw piles, suit picker for 8, legal highlighting/buttons;
   AI plays matching cards, saves 8s, chooses suit by hand count, easy random.
10. **liars-dice** (4-seat local AI) — 5 dice each (4 players), standard bidding
    (ones not wild unless you document; choose standard ones wild=off for
    clarity); each round roll seeded dice (hidden from others), each player sees
    own; state phase 'bidding'|'reveal'|'finished'; bids `{quantity, face}` must
    strictly increase (higher quantity any face or same quantity higher face);
    actions `{type:'bid', quantity, face}` or `{type:'challenge'}`; challenge
    reveals all dice, counts matching face (state lastBid), loser (bidder if actual
    >= bid else challenger) loses one die; player with 0 dice eliminated; next
    round starts with next active player, lastBid cleared; last player remaining
    wins (winner 0 if host else 1, winnerLabel); renderer shows seat cups/counts,
    your dice, previous bid/history, bid quantity/face controls with +/-, bid &
    challenge buttons, round reveal; AI easy random-ish legal bids/challenges,
    regular/pro estimate from own dice + bid history (legal bids generated via
    legalMoves; cap quantities).
