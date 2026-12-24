# Lodalite sprint — Play anytime

[Live site](https://lodalite.net/) · [Repository](https://github.com/jpeckenpaugh/lodalite-net)

A visitor arriving alone should be able to start playing immediately. Keep the existing fullscreen client, game lobbies, and Wire tables.

## Games

| Game | Sprint work |
| --- | --- |
| Tic-Tac-Toe | Add named AI opponents and Quick Play. |
| Checkers | Add named AI opponents that respect mandatory captures, multi-jumps, and crowning. |
| Chess | Add two-player chess with legal moves, special moves, checkmate, stalemate, and draws. Support human and AI opponents. |
| Gem Miner | Add solo Minesweeper and a two-seat duel against a human or AI. |

## AI players

Give each game three recurring opponents. Each has a stable name, recognizable avatar, visible AI label, and difficulty. Carry that identity from the lobby through the match and rematch.

- **Easy** makes occasional mistakes but always plays legally.
- **Regular** uses simple tactics and avoids obvious mistakes.
- **Pro** uses deeper search or stronger deductions where the game allows.

Quick Play starts a match against the Regular opponent. Players can also select a specific opponent from the lobby. Keep human availability counts separate from AI listings.

Use the same seat and move validation rules for humans and AI. Let the host run AI turns with a short, natural pause. Cancel pending moves when a match ends or restarts.

## Gem Miner

**Solo** opens a private, noncompetitive board immediately. Reveal safe tiles, flag suspected mines, and clear every safe tile to win. Support touch and mouse controls, a safe first reveal, and a quick restart.

**Duel** uses one shared board. Alternate turns after each successful reveal, including automatic expansion of empty tiles. Hitting a mine loses the match. Revealing the last safe tile wins. AI opponents may use only information visible to a human player.

## Client experience

Keep Quick Play visible in an empty lobby and put Solo alongside it for Gem Miner. Preserve Create Table, Invite, Join, and Watch. Fit all four game choices and each playable board within the viewport on desktop and mobile. Use the existing HUD, drawers, and overlays.

## Acceptance checks

- [ ] A lone visitor can play all four games at each AI difficulty and rematch the same opponent.
- [ ] Gem Miner Solo works without a second seat and stays out of public listings.
- [ ] Two independent browsers can complete a Chess match and a Gem Miner duel while a third watches.
- [ ] Existing human matches, share links, and lobby presence still work.
- [ ] Rotating a phone preserves the current turn and keeps the board fully visible.

## If time permits

Add live board miniatures, one clearly labeled AI exhibition in an otherwise empty lobby, and local win/loss records by opponent. Give each game distinct artwork within the existing shell.
