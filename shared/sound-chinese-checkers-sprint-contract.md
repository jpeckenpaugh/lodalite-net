# Chinese Checkers polish + simple sounds across Lodalite

Two parallel workstreams plus PM integration/QA. Do not edit another agent's
files; do not commit/push.

## Shared sound API contract (`js/sound.js`, owned by Sound agent)

Sound agent creates `js/sound.js` exporting:
```js
export function playSound(name, options = {}) -> boolean;
export function toggleSound() -> boolean;        // returns new enabled state
export function setSoundEnabled(enabled) -> boolean;
export function isSoundEnabled() -> boolean;
export function unlockAudio();
export function initSoundEffects(options = { root: document }); // global UI click hook
export const SOUND_CHANGE_EVENT = 'lodalite:sound-change';
```
Names: `'click'`, `'select'`, `'deselect'`, `'invalid'`, `'move'`, `'jump'`,
`'land'`, `'win'`, `'lose'`, `'notify'`, `'toggle'`. Synthesized Web Audio
(oscillator/noise envelopes), no external audio files/network; graceful no-op
when AudioContext unavailable or sound disabled. First user gesture unlocks.
Persist preference in `js/settings.js` (`sound: true` default) via
`setSetting('sound', enabled)`. `SOUND_CHANGE_EVENT` dispatched on window when
toggled. `playSound` reads current setting each call. Global click hook ignores
disabled controls and elements marked `data-silent`.

### Sound agent owns
- `js/sound.js` (new)
- `js/settings.js`
- `js/shell.js` (HUD speaker button wiring + Settings Sound row)
- `js/app.js` (call `initSoundEffects` / sync initial HUD state if needed)
- `js/views/table.js`, `js/views/euchre.js` (generic move / game-over sounds)
- `index.html`, `lobby.html`, `table.html` (add `#sound-btn` to HUD header,
  link `css/sound.css`; do not touch the existing importmap line — PM
  regenerates it at deploy)
- `css/sound.css` (new; speaker button muted styling/state)
- `tests/sound.test.js` (new) + optional e2e assertions in new test file only

Requirements:
- Top HUD speaker button next to the existing HUD icon buttons (e.g. before
  fullscreen), uses existing `volume` icon from `js/icons.js`; visible muted
  state (slash/class) and dynamic `aria-label`/`title` (`Mute sound` /
  `Unmute sound`), `aria-pressed` consistent; toggles sound, plays `'toggle'`
  or click only after enabling, persists across reloads; sync with Settings.
- Settings drawer gets a Sound on/off switch row next to Reduce motion.
- "Simple sounds across all apps": global UI click sound for buttons/links/
  selects across home/lobby/table/modals; generic move sound in TableView when
  a game's `gameState` advances (moveCount/action) for all games EXCEPT
  `chinese-checkers` (its renderer plays detailed hop sounds); generic
  win/lose/notify sound when a table transitions to finished for all games
  (including Euchre view), using local player seat when known (win if local
  wins, lose if local loses, notify for draw/spectator); no sounds on initial
  render/reconnect duplicate states. Do not make sound required for gameplay.
- Tests must run under Node (no real AudioContext) and browser; verify setting
  persistence, muted = no calls, playSound names map to synth functions,
  HUD button toggles/persists, generic hooks do not double-fire.

## Chinese Checkers agent owns
- `js/games/chinese-checkers.js` (only if adding exported path helper; keep
  legalMoves/AI behavior compatible and existing tests passing)
- `js/renderers/chinese-checkers.js`
- `css/games/chinese-checkers.css`
- `tests/games/chinese-checkers.test.js`
- `tests/e2e/chinese-checkers.spec.js` (new, allowed)

Requirements:
1. **Player perspective**: seat 0 viewer keeps Teal at bottom / Gold top; seat
   1 viewer sees Gold at bottom / own goal at top by rotating the board layer
   180° (and all holes/pegs/paths/hover/animation must align and remain
   clickable). Spectator keeps fixed neutral view (Teal bottom / seat 0
   perspective). HUD goal labels should be viewer-relative (own goal
   `Bottom → Top`, opponent `Top → Bottom`), while seat color names remain
   clear; keep `You` tags correct.
2. **Hover/focus move path hints**: when a peg is selected, hovering/focusing a
   legal destination highlights the complete path from source through every
   intermediate hole to destination with a bright SVG line + intermediate-hole
   highlight + destination emphasis; leave/blur clears it. Paths must match the
   actual jump/step path the engine uses (same path as `lastMove.path`). Touch
   still taps source → destination; keyboard focus shows hint. Must work
   rotated for seat 1.
3. **Hop animation**: on any new move (own, AI, remote) where `lastMove.path`
   has ≥2 holes, animate a temporary moving peg hopping hole-to-hole along the
   path with a short lead-in and landing beat (e.g. ~120-180ms lead-in,
   ~170-220ms per hop, ~140ms landing; cancel/replace cleanly if a newer state
   arrives). The board's destination peg should not visually snap before the
   hop lands (hide/soften destination until landing), then reveal. No animation
   on initial render or selections; respect Reduce motion (`data-reduce-motion`
   and/or prefers-reduced-motion) by skipping animation. Do not permanently
   mutate state; clean up timers/RAF/listeners on re-render/teardown and keep
   board fit/controls usable (briefly suppress clicks during the animation or
   handle overlap safely). Work in flipped seat-1 orientation.
4. **Sounds**: import `playSound` from `../sound.js` (contract above). Play
   `'select'` when selecting a peg, `'deselect'` when deselecting, `'move'` for
   a single-step move, `'jump'` for each hop in a jump chain (slight variation
   via optional `{step, index}` if desired), `'land'` at landing, `'invalid'`
   for ignored/illegal taps where possible. Play at animation milestones so
   sounds sync with hops. Do NOT play win/lose yourself (generic TableView hook
   handles finished result); don't duplicate move sounds from TableView.
5. Tests/verification: update/add unit tests for seat-1 rotation class/goal
   labels/hover path classes/animation booking/reduced-motion/sound calls
   (mock/real sound module safely in Node), keep existing engine/AI tests
   passing; add Playwright e2e covering seat 0 and seat 1 views (e.g. two
   browsers join, or renderer harness), hover path visibility, hop animation
   transition (reduced-motion off/on), no document scroll at 320/390/844/1366,
   sounds don't throw, and existing suite still passes.
