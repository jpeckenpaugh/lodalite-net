export default {
  "2048": {
    name: "2048",
    family: "Solo",
    mode: "solo",
    aliases: ["2048 puzzle", "merge tiles", "slide and merge", "threes"],
    summary: "Slide and merge numbered tiles on a 4x4 grid. Combine matching pairs to build a 2048 tile before the board jams with no merges left.",
    rules: [
      "A round starts with two tiles on a 4x4 board, each a 2 or a 4 chosen by a seeded random draw.",
      "Move all tiles up, down, left or right; equal tiles that collide merge into one tile worth double their value, once per move.",
      "After every move that changes the board, a new tile appears in a random empty cell: a 2 with 90% odds or a 4 with 10% odds.",
      "Your score rises by the value of every tile created by a merge, and the best score for the current game is tracked beside it.",
      "Creating a 2048 tile ends the round immediately as a win; there is no continue mode after reaching it.",
      "The round is lost when the board is full and no slide or merge is possible in any direction.",
      "Seeded randomness makes the opening tiles and every later spawn fully repeatable for the same seed and round."
    ],
    controls: [
      "Tap or click one of the four gold arrow buttons to slide every tile in that direction.",
      "Press the arrow keys or W, A, S, D on a keyboard to slide up, down, left or right.",
      "Swipe across the board on a touchscreen to slide in the swipe direction.",
      "Arrow buttons are dimmed when that direction would not change the board.",
      "The board shows your score, best score, live status and a win or game-over banner when the round ends.",
      "Spectators can watch the board and score but cannot send moves."
    ],
    advice: [
      "Keep your largest tile in a corner and build tiles toward it instead of scattering high values across the grid.",
      "Choose moves that keep several empty cells open; a full board with no adjacent equals is game over.",
      "Plan two moves ahead so a new 2 or 4 cannot trap your corner tile away from its matching partner.",
      "Build a steady row or column of descending tile values so merges chain cleanly toward the 2048 tile.",
      "Do not chase every merge: preserving a clean snake shape usually beats grabbing a few points early."
    ]
  }
};
