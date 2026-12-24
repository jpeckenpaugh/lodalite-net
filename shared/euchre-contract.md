# Euchre contract (server-authoritative, 4 seats)

Seats clockwise: **0 South (host)**, **1 West**, **2 North**, **3 East**.
Teams: seats 0+2 = team 0, seats 1+3 = team 1. Dealer rotates 0→1→2→3.
Euchre is server-authoritative in a dedicated Durable Object (`EuchreTableDO`) so
private hands/kitty never reach other players. The engine and AI are pure modules
imported by both the Worker and tests.

## Shared modules

- `shared/opponents.js` gets three `euchre` opponents (easy/regular/pro); Quick
  Play seats them at West/East/North (or any configured mix).
- `js/games/euchre.js` — pure rules engine (below).
- `js/ai/euchre.js` — `chooseEuchreAction(view, difficulty)` (below).
- `shared/protocol.js` — `GAMES.euchre` `{id:'euchre', name:'Euchre', tagline, seats:4}`;
  `LOBBY_IN.START_EUCHRE_TABLE = 'startEuchreTable'`.

## Rules engine API (`js/games/euchre.js`)

Named + default export `euchre`:

```js
id: 'euchre', name: 'Euchre', players: 4, teams: 2
createMatch(options = {}) -> state
legalActions(state) -> action[]            // actions for the current turn/phase
applyAction(state, action, seat) -> state  // validates seat === active seat, never mutates
redactState(state, viewerSeat, { allHands = false } = {}) -> view
```

Options: `{ targetScore = 10, stickDealer = true, allowAlone = true,
lonerPoints = 4, seed? }` (allow targetScore 1..15 for tests; UI offers 5/7/10).

Cards are strings like `'S9','S10','SJ','SQ','SK','SA'` for suits `S,H,D,C`; ranks
`9,10,J,Q,K,A`. Export card helpers: `cardSuit(card)`, `cardRank(card)`,
`cardColor(card)` (`'red'|'black'`), `sameColorSuits(suit)`, `trumpRank(card, trump)`
or similar, `leftBowerSuit(trump)`.

Match/hand state (JSON-serializable, pure):
```js
{
  game:'euchre', players:4, teams:2,
  options:{targetScore,stickDealer,allowAlone,lonerPoints},
  scores:[team0, team1], target: options.targetScore,
  handNumber, dealer,
  status:'playing'|'finished', winner:null|0|1, result:null|'match',
  phase:'bidding'|'discard'|'playing'|'finished',
  turn: seat,                       // active seat for bidding/discard/play
  hands: [[cards],[cards],[cards],[cards]], // 5 cards each (dealer 6 during discard)
  kitty: [cards],                   // 4 during deal; 3 while dealer holds upCard; 4 after discard
  upCard: card|null,                // turned-up card during first bidding round
  trump: null|'S'|'H'|'D'|'C',
  bidding: { round: 1|2, passed: [seats], forcedDealer?: boolean },
  makerSeat: null|seat, makerTeam: null|0|1,
  alone: boolean, aloneSeat: null|seat,   // declarer when alone; partner sits out
  trick: { leader: seat, plays:[{seat, card}] },
  tricksByTeam: [n,n],
  playedCards: [cards],
  lastTrick: null|{ plays:[{seat,card}], winnerSeat, winnerTeam },
  lastHand: null|{ handNumber, makerSeat, makerTeam, trump, alone,
    tricksByTeam:[n,n], points, scoringTeam, scores:[a,b], euchred, march, loner },
  seedBase
}
```

### Rules
- 24-card deck (9,10,J,Q,K,A × 4). Deal 5 each + 4 kitty; upCard = kitty top.
  Hand 1 dealer = 3 (South bids first); after each completed hand dealer rotates.
- Bidding round 1 starts left of dealer (seat dealer+1). Actions:
  - `{type:'orderUp', alone?:boolean}` (any seat except dealer; alone only if
    allowAlone and caller has option; makerSeat=caller, makerTeam=caller%2,
    trump=upCard suit; dealer adds upCard to hand (6 cards), upCard null, kitty 3,
    phase='discard', turn=dealer).
  - `{type:'pass'}`. All 4 pass → round 2, upCard suit turned down (upCard null,
    kitty restored to 4), bidding round=2, passed=[] and turn starts left of dealer.
- Bidding round 2: action `{type:'nameTrump', suit, alone?}`; suit cannot equal the
  turned-down upCard suit; any seat in order left of dealer including dealer. If all
  pass and stickDealer → forced dealer call: turn=dealer, legalActions only
  nameTrump excluding turned suit (UI shows "Dealer must name trump"); if
  stickDealer false → pass out: no score, new deal with dealer rotated (handNumber
  increments? keep scores; start fresh hand with next dealer).
- Discard: dealer has 6; only legal action `{type:'discard', card}` from dealer's
  hand; discard goes to kitty (4), hand back to 5; phase='playing'; first leader =
  next active seat clockwise from dealer (skipping declarer's partner if alone).
- Playing: action `{type:'play', card}` from active seat's hand. Must follow led
  suit if possible (trump led means trump incl. bowers; left bower counts as trump
  and not its printed suit). Active seats when alone = all except declarer's
  partner `(makerSeat+2)%4` (partner sits out, does not play). Trick completes when
  all active seats played once; winner = highest trump (right bower > left bower >
  other trump A K Q 10 9) else highest card of led suit (A K Q J 10 9). Winner leads
  next. Track tricksByTeam. 5 tricks per hand.
- Scoring after 5 tricks: makerTeam tricks M. If M>=3: +1 (M=4) or march +2 (M=5,
  or +lonerPoints if alone e.g. 4). If M<3: euchred, defenders +2. Update scores;
  if score>=target → status finished, winner team, result 'match', phase 'finished'.
  Else automatically start next hand (dealer rotates, new deal, same scores/options/
  handNumber+1, phase bidding, lastHand set).
- Win/maker seat can be either side; solo partner seat hand stays but inactive.
- `legalActions` returns only actions for current phase/turn. `applyAction` must
  validate seat === state.turn (where relevant), action matches legalActions, never
  mutate, throw clear Errors on illegal, be deterministic for a seed.

### Redacted view (`redactState(state, viewerSeat, opts)`)
Public fields: game, phase, scores, target, options, handNumber, dealer, status,
winner, result, turn, trump, upCard, bidding, makerSeat, makerTeam, alone,
aloneSeat, trick, tricksByTeam, playedCards? (public played cards; okay),
lastTrick, lastHand, kittyCount, handCounts, sittingOut.
- `viewerSeat` 0..3: `youSeat: viewerSeat`, `hand: state.hands[viewerSeat]`,
  `sitsOut: alone && viewerSeat === (makerSeat+2)%4`,
  `legalActions: viewerSeat === state.turn && state.status==='playing' ? legalActions(state) : []`.
- Spectator (`viewerSeat = null`): `youSeat: null`, `hand: null`, `sitsOut:false`,
  `legalActions: []`; hands hidden as counts. If `opts.allHands` true (optional
  omniscient spectator), include `hands: state.hands` for spectators only.
- NEVER include `hands` for other seats (only counts) or `kitty` cards for players
  or spectators. `seedBase` must be omitted from redacted views. `handCounts` array
  of 4 numbers; `sittingOut` array booleans.

## AI (`js/ai/euchre.js`)

```js
export function chooseEuchreAction(view, difficulty) // view = redacted view for AI seat
```
- view is the AI seat's own redacted view (contains `hand`, `legalActions`, public
  state; no other hands/kitty/seed). Return one legal action object from
  `view.legalActions`; never throw; fallback random legal action; null if none.
- `difficulty`: easy/regular/pro. Bidding: evaluate hand strength (trump count,
  bowers, aces, off-suit weakness) and alone consideration; Easy loose/random,
  Regular sensible, Pro stronger (targeted suit/card play). Discard: lowest-value
  non-trump (Pro avoids breaking bowers/aces; Easy random-ish). Play: follow suit
  legality handled by legalActions; Easy random/loose; Regular trick-aware (win
  cheaply, lead trump/aces, partner awareness); Pro tracks played cards, counts
  trump, favors partner when partner winning, avoids getting euchred, etc.
- Tests `tests/ai/euchre.test.js`: legal actions across bidding/discard/playing for
  all difficulties, visible-info only (AI behavior independent of hidden hands same
  visible view but changed other hands/kitty? view doesn't include them anyway),
  pro beats easy in repeated seeded deals (optional), performance bounds.

## Wire (`EuchreTableDO`)

New Durable Object class in `wire/src/euchre-table.js`, binding `EUCHRE_TABLE`
(wrangler.jsonc + migration `new_sqlite_classes` including EuchreTableDO). Worker
`/ws/table` routes `game==='euchre'` to `env.EUCHRE_TABLE.idFromName(tableId)`.
Same `/ws/table` upgrade/session/name/mode validation. LobbyDO owns `euchre` tables
too (tables directory/hub summaries/players/spectators), using EuchreTableDO for
internal init and table-update/table-closed notifications.

### Messages (client ↔ EuchreTableDO)
Client -> server:
- `{type:'takeSeat'}` (seat visitors/join; fills first small open seat; mode=join auto)
- `{type:'watch'}` (spectator)
- `{type:'euchreAction', action}` (seated human only, validated by engine)
- `{type:'leave'}` (explicit leave)
- `{type:'rematch'}` (host only while finished: restart match same seats/options)
- `{type:'resync'}`
Server -> client:
- `{type:'euchreState', table: summary4Seat, view: redactedView, you:{sessionId,nickname,role,seat}}`
  - `role`: 'host' for seat0, 'guest' for other seated humans, 'spectator', 'visitor'.
  - `table.seats` length 4; AI seat metadata as before; `singlePlayer:false`.
  - `table.options` = euchre options; `table.status`: 'waiting' (open seats remain) | 'playing' | 'finished'; occupied, open, spectatorCount, spectators, hostSessionId, hostName, tableId, number, game, createdAt.
- `{type:'error', code, message}`
- `{type:'closed', reason}` then close sockets.
- `{type:'notice', message}` optional.

### Seat/start/lifecycle
- Lobby `START_EUCHRE_TABLE` message `{type:'startEuchreTable', game:'euchre', options, seatConfig}` where `seatConfig` is array length 4 (seat0 must `{kind:'host'}`; seats1-3 each `{kind:'ai', opponentId}` or `{kind:'open'}`). LobbyDO validates game/opponents/options, creates table via EuchreTableDO `/internal/init`, stores summary, broadcasts, returns `{type:'created',game,tableId,number}`. Lobby human counts exclude AI seats. Table cards show 4 seats/open count; Join appears if status waiting/open>0; Watch/Observe for others; host already seated uses Open table.
- EuchreTableDO `/internal/init` sets seats: host occupied seat0; AI seats occupied with metadata; open seats null. `reserved` not needed. If no open seats → status playing and start match immediately (engine.createMatch(options)); else status waiting. `takeSeatInternal` fills first null seat; when last open seat filled → start match, status playing; broadcast lobby update. joinable seat count = null seats among 4; visitors/spectators see open count; `takeSeat` error if none; no spectators can act.
- Start match when all 4 seats occupied (no null): engine.createMatch(options) (seed random per match); schedule AI if first active seat (bidding seat left of dealer = seat0 host, so usually human; but if host? host human always; still generic). Broadcast euchreState to every socket with per-seat redacted view (`viewerSeat` for seated human socket, null for spectators/visitors) and guest/host role; AI seats have no sockets.
- AI turns: after any state change, if active seat is AI seat, schedule `chooseEuchreAction(redactState(state, aiSeat), difficulty)` after short delay (env `AI_DELAY_MS` override for tests, default ~650ms; may vary by difficulty), validate returned action is in legalActions, apply, continue until human/spectator-only/finished. Cancel pending AI work on close/rematch/leave. Use DO alarm or timer with persistence-safe guard; tests may force short delay. Broadcast after each applied action (or after AI chain step; broadcasting each action lets UI animate; for consecutive AI turns broadcast between actions with delays).
- Human `euchreAction`: seat from socket attachment; only if seated human, status playing, action matches legalActions, engine.applyAction; broadcast; schedule AI if needed. Illegal -> error message to sender.
- Rematch: host only when status finished; engine.createMatch({...table.options, seed:random}) new match scores 0; status playing; seats/AI unchanged; broadcast.
- Leave/disconnect: waiting table: host leave closes table; other human leave frees seat (broadcast/lobby update). Active/finished match: host leave closes table (notify lobby/clients `closed` host_left); non-host seated human leave/disconnect → AI takeover of that seat: replace seat with Regular euchre opponent metadata (`isAI:true`, etc.) so match can continue; update lobby? lobby summary seat; schedule AI if needed; broadcast. Spectators/visitors just removed. Reconnect seated human during same session resumes. Expose `/internal/table-update` and `/internal/table-closed` to LobbyDO; `/internal/init`; maybe `/internal` other not needed.
- `cloneSeats`/seat utilities in wire/src/util.js: generalize to dynamic seat counts (length 4 for euchre; preserve 2 for existing games; existing tests must pass). `tableSummary`/`normalizeSummary` accept 4 seats, compute occupied/open from seats length; singlePlayer/AI logic unchanged. LobbyDO computeView/players/table updates should handle 4 seats, open counts, Join-ready euchre tables; existing LobbyDO code hardcoded assumptions must be generalized carefully. `/internal/init` in LobbyDO callTable must choose `env.EUCHRE_TABLE` for game euchre (binding); `notifyLobby` from EuchreTableDO posts to LobbyDO internal endpoints (same paths as TableDO).
- Existing 7 games' TableDO/lobby/worker tests must continue passing; add EuchreTableDO tests: 1 human + 3 AI full hand/match with fast AI delay (configure targetScore 1), redaction (other hands/kitty absent, spectator hides hands), 2 human + 2 AI join/start, configuration validation, AI turns, invalid action/spectator action rejection, rematch, host close, non-host AI takeover, lobby counts/table card metadata.

## Client UI (`js/views/euchre.js`, lobby additions, `css/euchre.css`, `js/art.js`)

- Lobby Euchre: replace AI quickbar/Create flow with:
  - **Quick Play** (host South + AI seats West/East/North = easy/regular/pro recurring opponents) and **Configure Table** button opening modal with per-seat selector for West/North/East (Open human, or one of 3 AI opponents), plus rule options: target score 5/7/10 (default 10), Stick the dealer toggle, Allow lone hands/loner points (4 default) maybe. Sends `{type:'startEuchreTable', game:'euchre', options, seatConfig:[{kind:'host'}, ...]}`; navigate table on `created`. Hide generic Create Table action in Euchre bottom bar; AI opponents still visible in sidebar? show Euchre AI opponents list (3) maybe Play buttons could use Quick Play style? Simpler: show AI list but Play button for Euchre could start a configured table? Requirement host designates seats; AI list play maybe fill one seat? Avoid confusion: hide AI section for Euchre or list read-only? Could show AI opponents with flavor/Play = config with that AI in West and other two Regular? Better: keep AI section hidden for Euchre? User asked host configures; modal lists opponents. I'd hide AI sidebar section for Euchre (like Solitaire) and show Quick Play + Configure; lobby table cards show 4 seats/join/watch; existing Invite/Watch/Join semantics for euchre open seats via table card Join; player context menu Invite still exists for humans but Euchre invite could work? Lobby invite creates 2-seat generic table via createTableForHost; for Euchre must disallow invites (hide Invite action for Euchre or server rejects). Keep observe only. Hide Create Table action bar for Euchre; bottom Players + maybe no center.
- Euchre view: `createEuchreView({root, ctx})` interface activate(route)/deactivate()/confirmLeave()/refreshIdentity? App wires it. Uses existing `WebSocket` via ctx.wire.connectTable? Existing WireManager.connectTable params {game,tableId,mode,session,name,handlers}; uses WireSocket path `/ws/table`; works for Euchre DO. `ctx.wire.sendTable(message)`, `disconnectTable()`, `reconnectTable()`. Handlers receive Euchre messages (`euchreState`, `error`, `closed`, `notice`).
  - Route `/table.html?game=euchre&table=<id>[&mode=join|watch]`.
  - Table DOM: fullscreen viewport; 4 seats arranged around felt table (South bottom, West left, North top, East right), partnership/team styling, scores HUD (Us/Them or North/South vs East/West), dealer chip, trump indicator/upCard, trick center with 4 card slots, your hand (5 cards fan bottom) when seated human, AI/other hands face-down counts, bidding action panel (Order Up / Pass, suit picker + Alone toggle, forced dealer prompt), discard mode (pick one of 6 cards), play mode (click legal card; illegal disabled), waiting room with 4 seat cards + open/join/watch/share info, visitors chooser (Take seat if open / Watch), spectators public view with face-down hands, results modal with final scores and Rematch (host) / View board, share modal + participants drawer maybe reuse existing ctx.ui modal/drawer APIs (see table.js for patterns; or implement own using ctx.ui). Could reuse `openShareModal` logic/QR via qrcode global; implement in euchre.js.
  - Preserve HUD/shell/action bar: action bar Leave/Share/Players; host Rematch only in results modal; Euchre view handles leave confirmation via ctx.ui.confirm like table.js. App guard will call euchreView.confirmLeave if present.
  - Mobile portrait: compact 2x2 seats + trick center + hand fan; landscape/desktop compass table. Board/view fits viewport, no doc scroll; cards readable/tappable; trump/score visible; rotate preserves state (server state; reconnect? orientation change just CSS).
  - Missing/closed/connection status overlays using ctx.ui.showStatus; retry/back to lobby; host leave closes.
  - `js/art.js`: add Euchre GAME_ART + miniBoardSvg (4 cards/felt); home grid for 8 tiles (4x2 desktop 4 columns x2 rows with 8-col grid; mobile 2x4; update CSS in css/euchre.css or existing? PM will adjust home grid; UI subagent owns euchre.css only; add overrides there).

## App integration (PM)
PM will add #view-euchre shell element + app view selection + route handling and link css/euchre.css; UI subagent exports createEuchreView exactly.
