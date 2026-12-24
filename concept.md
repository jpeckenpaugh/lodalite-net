# Lodalite Game Hub

Build a small multiplayer site at [lodalite.net](https://lodalite.net/). A visitor picks a nickname, enters a game lobby, and can start a table, invite someone, join an open seat, or watch a match.

Use the existing repository `git@github.com:jpeckenpaugh/lodalite-net.git`. Replace the placeholder homepage with a static HTML, CSS, and JavaScript hub. Keep the existing `CNAME` for `lodalite.net`.

## Hub and lobbies

Remember the nickname in the browser. Give each connected participant a session ID so two people with the same name remain distinct.

Show Tic-Tac-Toe and Checkers on the homepage with live counts of players and open tables. Each game has its own lobby with a **Create Table** button and two lists that update without refreshing.

| List | Show | Actions |
| --- | --- | --- |
| Players | Nickname and status, such as available, playing, or watching | Invite an available player or observe their match |
| Tables | Table number, occupied seats, open seats, match status, and spectator count | Join an open seat or observe |

Inviting someone creates a table if needed and reserves the second seat. The recipient sees the host and game and can accept or decline. Release the seat on decline or timeout.

## At the table

The creator hosts the game and takes the first seat. Show the board, both names, whose turn it is, and a share link with a QR code. Opening the link takes a visitor directly to the table, where they can choose an available seat or watch.

Start when both seats are occupied. Spectators see the current position immediately, including when they arrive mid-game. Show the result and offer a rematch at the same table. Players can return to the lobby at any time. If the host leaves, close the table and tell everyone why.

Keep the layout readable on a phone. Make the board easy to tap and distinguish the active player from spectators.

## Wire

Serve the static site through GitHub Pages. Deploy Wire as a Cloudflare Worker at `wss://wire.lodalite.net`. Keep the Worker code and Wrangler configuration in the same repository.

- Use one Durable Object per game lobby for presence, invitations, and the table directory. Derive hub counts from the lobby summaries.
- Use one Durable Object per table for WebSocket connections, seat assignments, and message relay. Enforce roles at the relay. Accept move requests only from seated players and board updates only from the host.
- Run the game rules in the host browser. The host validates each move, applies it, and sends the resulting board, turn, and match status through Wire. Send the latest position to new observers.
- Update lobby listings when seats change, a match starts or ends, or a table closes. Remove disconnected participants from live counts.

## First playable test

Open three independent browser sessions. Alice invites Bob from the Tic-Tac-Toe lobby. Bob accepts and makes a move after Alice opens. Carol joins as an observer and sees the same board immediately. Verify that Carol cannot move, both players can finish and rematch, and the lobby reflects the table closing.

Repeat with Checkers using the public Join button. Verify mandatory captures, consecutive jumps, and crowning.
