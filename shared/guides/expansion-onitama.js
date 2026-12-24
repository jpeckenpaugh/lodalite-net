export default {
  onitama: {
    name: "Onitama",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["onitama", "onitama board game", "martial chess", "sensei's path base game"],
    summary: "Move your Master and two Students on a 5x5 board using two shared movement cards, swapping each played card with the side card.",
    rules: [
      "South moves first with a Master at (4,2) and Students at (4,0) and (4,4); North mirrors on row 0 with a Master at (0,2).",
      "Each player holds two of the 16 standard movement cards; a fifth side card sits between the hands and all five cards are public.",
      "A turn picks one hand card and moves one of your pieces to an exact offset shown on that card; intervening squares do not block jumps.",
      "You may land on an empty square or capture an opponent piece, never on your own piece; Students and Masters use the same card pattern.",
      "After moving, the played card swaps with the side card: the old side card enters your hand and your played card becomes the new side card.",
      "Capture the opposing Master, or move your own Master onto the opponent's starting temple square, to win immediately.",
      "If 200 plies pass with no winner, the game ends as a draw; there is no repetition rule or extra draw condition."
    ],
    controls: [
      "Click one of your two hand cards to select its movement pattern; the mini 5x5 diagram highlights the exact offsets.",
      "Click a highlighted own piece to select it, then click a glowing destination square to submit that exact move.",
      "Click the selected card again, or click the selected piece, to clear the selection before choosing another.",
      "Card panels show both hands and the side card; North's cards are rotated 180 degrees to match the South-at-bottom board.",
      "The board marks both temple squares, highlights the last move, and shows capture destinations with an orange ring.",
      "Use the player chips and status line to see whose turn it is and why the game ended."
    ],
    advice: [
      "Threaten the enemy Master before grabbing material; one missed threat ends the game immediately.",
      "Watch the side card: whatever you play gives your opponent access to that pattern on their next turn.",
      "Advancing your Master toward the enemy temple can win without capturing anything, so keep lanes open.",
      "Use long jumps like Tiger, Crab and Dragon from the back rank to create sudden threats.",
      "Students are cheap screeners: keep one near your Master and use the other to crowd the enemy temple."
    ]
  }
};
