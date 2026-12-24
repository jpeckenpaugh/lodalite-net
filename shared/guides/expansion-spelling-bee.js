export default {
  "spelling-bee": {
    name: "Spelling Bee",
    family: "Word & Hidden",
    mode: "solo",
    aliases: ["spelling bee", "spelling-bee", "pangram", "honeycomb word game", "bee word puzzle"],
    summary: "Build words of four or more letters from a seven-letter honeycomb; every word must use the gold center letter, and a pangram uses all seven.",
    rules: [
      "Each seeded puzzle gives seven distinct letters: one gold center letter plus six outer letters, with at least eight valid dictionary words to find.",
      "Type words of 4 to 8 letters using only the hive letters; letters may be reused, but every word must contain the gold center letter.",
      "A pangram uses all seven hive letters at least once and earns a 7-point bonus on top of its length score.",
      "Scoring by length: 4 letters = 1, 5 = 2, 6 = 3, 7 = 5, 8 = 7; add +7 for a pangram.",
      "Your score climbs through ranks from Beginner to Genius; finding every valid word clears the puzzle and makes you Queen Bee.",
      "Press End puzzle to stop early; the round finishes as ended with your current score and found words."
    ],
    controls: [
      "Type a word in the entry box and press Submit or Enter; tapping a hive letter appends it to the entry.",
      "Use Shuffle hive to rearrange the six outer letters locally; the gold center letter never moves.",
      "Found words appear grouped by length with their points, and pangrams carry a PANGRAM star label.",
      "Watch the score, words found, rank name and progress bar update after each valid word.",
      "Invalid, repeated or center-less words show a brief inline message and are not submitted.",
      "Press End puzzle to finish the round immediately and see the ended banner and final tally."
    ],
    advice: [
      "Start with short words built around the center letter to build momentum and learn which letter clusters pay off.",
      "Hunt for pangrams using all seven letters, since the +7 bonus makes them worth more than any other single word.",
      "If a word is rejected, check that it uses the gold center letter and only the six outer letters.",
      "Use Shuffle hive when the board looks stale; a new arrangement often makes hidden words jump out.",
      "Aim to clear the whole list for the Queen Bee finish, but press End puzzle when you are ready to stop."
    ]
  }
};
