# Lodalite.net sprint — Game discovery and player identity

[Live client](https://lodalite.net/) · [Repository](https://github.com/jpeckenpaugh/lodalite-net) · [Play Park reference](https://github.com/jpeckenpaugh/pp-livive-net)

**Goal** Give every player and opponent a recognizable face. Make it easy to find a game by name, type, or who can play. Keep the board and controls usable at every viewport size.

## Delivery order

1. Fix the mobile INDEX collision first. Inventory the current catalog, opponent IDs, asset sources, and supported modes. Capture baseline screenshots, transfer sizes, and connection counts.
2. Assign the asset pipeline and game metadata to separate owners. Use both in a working preview of Checkers, Euchre, and Gem Miner. Review the preview on desktop and phone before applying it across the catalog.
3. Roll out the approved artwork, avatars, discovery controls, and INDEX actions. Assign a QA owner to verify every game and record exceptions.

Keep the existing fullscreen SPA, direct links, QR invitations, and game rules working throughout. Keep routine actions visible and explanations in contextual overlays.

## 1. Protect the playing surface

At 390 × 844 the INDEX launcher covered the rightmost Euchre card, Players control, and part of a home tile. Dock INDEX in the HUD. Open it on request in a dismissible drawer. Restore focus to the initiating control on close.

Verify the actual tap targets. Bid in Euchre, play the rightmost legal card, open Players, then leave and select the bottom-right catalog tile. Repeat in landscape. INDEX must never intercept those taps.

## 2. Build a local artwork library

Use pinned npm dependencies and a repeatable asset build. Publish only selected SVGs and required local generators. Keep runtime asset requests on the site.

| Source | Use |
| --- | --- |
| [Lucide](https://lucide.dev/icons/) | HUD, settings, player list, invites, sharing, favorites, rules, and spectator actions |
| [Game-icons.net](https://game-icons.net/) via `@iconify-json/game-icons` | Game emblems, category symbols, dice, tokens, and subtle cover patterns |
| [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) | Selected color illustrations where system emoji currently vary by device |
| Existing Lodalite renderers | Recognizable board previews and playable pieces |

Use one illustration style per surface. Keep labels or accessible names on controls. Give each cover a large recognizable board, a game-specific accent, and a compact title and activity line. Test both tall and wide tiles. Reserve green indicators for meaningful activity and show connection health once in the HUD.

Record source, author, package version, artwork license, required notices, and modifications in `assets/ATTRIBUTION.md`. Verify each selected DiceBear style separately. Include required credits and license links under Settings → Credits.

## 3. Port Play Park avatars

Start with [DiceBear wrapper](https://github.com/jpeckenpaugh/pp-livive-net/blob/main/vendor-src/dicebear.js), [recipes and rendering](https://github.com/jpeckenpaugh/pp-livive-net/blob/main/src/avatar.js), [appearance options](https://github.com/jpeckenpaugh/pp-livive-net/blob/main/data/avatar_config.json), and [animation](https://github.com/jpeckenpaugh/pp-livive-net/blob/main/src/animation.js). Adapt the local esbuild workflow using `@dicebear/core` and `@dicebear/styles`. Bundle Voxel Art and Voxel Bot only.

- **Humans** — Generate a stable Voxel Art portrait on first visit. Save a versioned seed and appearance recipe locally. Offer hair, clothing, accessories, colors, randomize, preview, save, and cancel in the profile overlay. Preserve existing nicknames and sessions.
- **AI** — Assign each named opponent a permanent Voxel Bot recipe keyed by game and opponent ID. Use green, blue, and gold or violet accents for Easy, Regular, and Pro. Retain explicit AI and difficulty labels. Add a short play-style description and local head-to-head record where results can be attributed to one opponent.
- **Shared identity** — Show the same portrait in the HUD, lobby, invitations, seats, and results. Relay validated recipe fields through Wire so peers and spectators render the same look. Keep session IDs independent of names and avatars. Fall back to initials for older clients or invalid recipes.
- **Motion** — Add restrained idle, thinking, joining, win, and loss reactions. Animate visible portraits only, cache rendered variants, and respect reduced motion. Keep active cards, pieces, and turn indicators clear.

## 4. Make the catalog easy to navigate

Maintain one game registry for tiles, filters, lobbies, rules, and INDEX. Record stable ID, title, aliases, family, artwork, seat count, supported modes, and rules link. Verify each entry against the implementation. Distinguish local AI seats from human seats that friends can join online.

- Add search and compact filters for All, Favorites, Board, Cards, Puzzles, Dice, and Words. Surface recent games and tables with open seats. Store preferences locally and restore position when returning from a lobby.
- Support familiar aliases such as Chinese Chess and Four in a Row. Display relevant Solo, AI, Online, and Watch capabilities with accessible labels. Fix singular counts and simplify small-screen statistics.
- Put Rules within reach during play. Let INDEX find games by family, player count, or availability, explain rules, and open the matching lobby or prefilled table setup. Let the player confirm before starting or joining.
- Keep Quick Play, Solo, and Create Table prominent where supported. For occupied tables, show a miniature preview using only public spectator data. Keep private hands and hidden puzzle information concealed.
- Measure homepage subscriptions, traffic, and reconnect behavior with the full catalog. If each tile opens a separate live connection, use one summary feed and subscribe to detailed updates only for the active lobby or table.

## Follow-up if capacity allows

Pilot one clearly labeled AI exhibition in an empty lobby. Show a live board preview and an Observe action. Exclude AI seats from human counts and let the exhibition finish when human tables become active.

## Release checks

- [ ] Check every catalog entry for correct artwork, modes, rules, launch, and return navigation. Exercise one complete game per distinct execution model.
- [ ] Verify the pilot games at 320 × 568, 390 × 844, 844 × 390, 768 × 1024, and 1366 × 768. Check rotation, touch, keyboard focus, reduced motion, and internal scrolling.
- [ ] Use two independent browsers and a spectator to verify shared portraits, invitations, reconnects, seat changes, and hidden information. Verify solo play stays private.
- [ ] Confirm avatar edits persist, Cancel discards changes, and AI identities survive reloads and rematches. Confirm no external avatar requests.
- [ ] Run the repository checks and a clean asset build. Report before/after payload and connection counts, screenshots, test results, credits, and any remaining issues.

**PM handoff** Deliver the preview first, then a short release summary with links to changes and a game-by-game test matrix. Mark untested paths explicitly.
