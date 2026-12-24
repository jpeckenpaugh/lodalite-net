export default {
  "love-letter": {
    name: "Love Letter",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["love letter", "love letter card game", "courtship card game", "favor tokens"],
    summary: "Win the court's favor: draw one of 16 cards, play one of your two, knock out rivals and be the first to 4 favor tokens.",
    rules: [
      "Four players each start with one card; the round starter draws a second, and one card is removed face-down from the 16-card deck.",
      "On your turn play one of your two cards; Guard guesses a rival's card, Priest privately views it, Baron compares values and the lower card is out.",
      "Handmaid shields you from all effects until your next turn; Prince makes a target discard and redraw, King swaps hands, Countess has no effect.",
      "Holding Countess with King or Prince forces you to play Countess; playing Princess eliminates you, and a Prince-discarded Princess is also out.",
      "Last player standing wins the round; if the deck runs out, the highest remaining card wins, with ties broken clockwise from the round starter.",
      "Each round win earns one favor token; rotating the starter, first to 4 tokens (options.target) wins the match.",
      "A protected player may still be targeted, but effects are ignored; with an empty deck a Prince discards and eliminates its unprotected target."
    ],
    controls: [
      "Tap a card in your own hand to play it; Handmaid, Countess and Princess play immediately.",
      "Guard, Priest, Baron, Prince and King open a target picker; tap a highlighted seat button to choose.",
      "Guard then shows seven guess buttons (every card except Guard); tap a guess to send the exact move.",
      "Tap Cancel to clear the selected card and target; opponent hands and other players' peeks stay hidden.",
      "The center shows public discards, the public log, your private peeks, and each seat's favor tokens and Handmaid shield."
    ],
    advice: [
      "Save a high card like Princess or Countess for the end of the round, but play Countess immediately when paired with King or Prince.",
      "Play Guard when a rival has 3 tokens; use discard counts to guess the card most likely still in their hand.",
      "Baron is powerful only when your other card is high; with Guard or Priest in hand, comparing hands risks eliminating yourself.",
      "Prince can cycle a low card on yourself or force a rival to replace a strong card; never self-target Prince while holding Princess.",
      "Priest information is private to you: use it to aim a later Guard guess or choose a safer Baron or King target."
    ]
  }
};
