export default {
  "tsuro": {
    name: "Tsuro",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["tsuro path game", "tile path game", "tsuro of the seas", "path tile duel"],
    summary: "Lay winding path tiles and walk your pawn along them. Stay on the 6x6 board while steering your rival toward the edge or a collision.",
    rules: [
      "Each player holds 3 tiles from a deterministic 35-tile deck; tiles have 4 paired lines joining 8 edge ports and can be rotated 0, 90, 180 or 270 degrees.",
      "On your turn place one tile in the empty cell your pawn is about to enter so a line connects to your pawn's current port.",
      "Trace your pawn through the new tile and any existing tiles the path reaches; it stops at the first empty cell, where it waits for your next turn.",
      "If the path leaves the board, your pawn is eliminated and your opponent wins immediately.",
      "If the path reaches the cell where the opponent's pawn is waiting, both pawns are eliminated and the round is a draw.",
      "Draw one tile after each placement while the deck has tiles; if the player to move has no tile left to place, both surviving pawns draw.",
      "Seat 0 (South) enters from the top edge at column 3; seat 1 (Guest) enters from the bottom edge at column 4."
    ],
    controls: [
      "Tap a tile in your hand to select it; the ghost preview appears on the glowing target cell.",
      "Tap Rotate to turn the selected tile clockwise in 90-degree steps before placing it.",
      "Tap the highlighted target cell to place the selected tile and move your pawn along the traced path.",
      "Tap another hand tile at any time to switch tiles; the rotation resets to 0 degrees for that tile.",
      "Your opponent's hand is shown only as face-down tile counts, and spectators see both hands face down."
    ],
    advice: [
      "Check the whole traced path before placing: a line can run through several existing tiles and carry your pawn off the board.",
      "Avoid ending your turn with the opponent's pawn sitting right next to your waiting cell, where a shared path causes a draw.",
      "Keep your pawn near the middle of the board where more empty cells remain for future placements.",
      "Save a tile with a harmless loop between two inner ports for turns when the outer edges look dangerous.",
      "When the deck runs low, remember each player draws only after placing, so plan around your remaining hand tiles."
    ]
  }
};
