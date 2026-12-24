export default {
  "freecell": {
    name: "FreeCell",
    family: "Cards & Dice",
    mode: "solo",
    aliases: ["freecell", "free cell", "freecell solitaire", "free cell solitaire", "open solitaire"],
    summary: "Sort all 52 face-up cards into four suit foundations using eight columns, four free cells and supermoves, without getting stuck.",
    rules: [
      "All 52 cards are dealt face up into 8 columns: columns 1 to 4 hold 7 cards each and columns 5 to 8 hold 6 cards each; every deal comes from a seeded shuffle.",
      "Four free cells each hold one card, and four foundations build upward by suit from Ace to King; cards never move back off a foundation.",
      "A tableau column builds downward in alternating colors, so a red 6 may sit on a black 7, and an empty column accepts any card or valid sequence.",
      "A valid descending alternating-color sequence can move as one supermove when its length is at most (empty free cells + 1) x 2 to the power of empty other columns.",
      "Columns that are neither the source nor the destination count as empty other columns; moving a whole column onto an empty column is skipped as a pointless relabel.",
      "Free-cell moves only target the lowest empty free cell, and only the top card of a column can move to a free cell or a foundation.",
      "Win by placing all 52 cards on the foundations; if no legal move remains before that, the deal ends as stuck."
    ],
    controls: [
      "Tap any card that can legally move to select it; legal destinations light up in teal, and a selected tableau sequence highlights every card that will travel with it.",
      "Tap a highlighted tableau column, empty free cell or foundation to move the selected card or sequence there.",
      "Tap a different movable card to switch your selection, or tap the selected card again to cancel it.",
      "Tapping the top card of a highlighted column moves your selection there instead of reselecting that card.",
      "Watch the header for moves and cards home, the footer progress bar, and the result banner for solved or stuck; spectators see the full table with no controls."
    ],
    advice: [
      "Send low cards to the foundations early to make room, and only park a card in a free cell when it unlocks a useful card or column.",
      "Keep at least one free cell and one empty column available before attempting long supermoves; capacity grows quickly with each empty column.",
      "Expose Aces and 2s buried in long columns first, since every foundation must start from the Ace of that suit.",
      "Avoid burying low cards under high ones when building sequences, and prefer moves that empty a whole column.",
      "If a deal looks stuck, check whether a buried card can be freed by moving a sequence to an empty column instead of filling a free cell."
    ]
  }
};
