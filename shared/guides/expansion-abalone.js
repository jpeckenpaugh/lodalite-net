export default {
  abalone: {
    name: "Abalone",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["abalone", "abalone board game", "marble push", "sumito"],
    summary: "Push opposing marbles off a 61-cell hexagonal board with lines of up to three marbles and be first to eject six.",
    rules: [
      "South (seat 0) moves first from the bottom rows with 14 marbles; Guest (seat 1) holds the top rows with 14 marbles.",
      "Each move shifts 1, 2 or 3 of your marbles in a contiguous straight line one hex in one of six directions.",
      "A group may push an adjacent opposing line only when your group is strictly larger: 2 pushes 1, 3 pushes 1 or 2, and 3 never moves.",
      "Pushing an opposing line whose far end is off the board ejects its front marble; the first seat to eject six opposing marbles wins.",
      "Your own marbles can never leave the board, and a group cannot move into a friendly marble.",
      "If a seat has no legal move on its turn, it loses; a long game reaching 400 plies is scored as a draw."
    ],
    controls: [
      "Tap one of your marbles to select it; tap an adjacent own marble to extend the selection into a straight group of up to three.",
      "Tap a highlighted destination hex or one of the six arrow buttons to play the matching legal move for that group.",
      "Tap a selected end marble to shrink the group, or tap a single selected marble again to clear the selection.",
      "The top HUD shows each seat's ejected count out of six, filled pips, whose turn it is and the game status.",
      "The last move is marked with a pale ring on the marbles that moved, and blocked groups show a no-move hint."
    ],
    advice: [
      "Keep your marbles connected in pairs or triangles so they cannot be pushed off the rim easily.",
      "Control the centre hexes first; marbles near the edge are much easier to eject.",
      "Build lines of three to push opposing pairs and open a path toward the edge.",
      "Watch for opposing lines of three behind your edge marbles, and step out of their push lane before they strike.",
      "When you are one ejection from winning, check every opponent push that could eject one of yours first."
    ]
  }
};
