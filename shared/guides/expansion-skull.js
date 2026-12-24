export default {
  "skull": {
    name: "Skull",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["skull", "skull and roses", "skull card game", "bluffing game", "skull roses"],
    summary: "Four players place hidden coasters, bid on roses, and dare to reveal stacks. Win two points or outlast everyone by avoiding skulls and smart discards.",
    rules: [
      "Each seat starts with four hidden coasters, one skull and three roses, shuffled from the match seed; you always place the next coaster in your own order.",
      "The starting seat must place one coaster face down; every other active seat may place one coaster or pass once, and only the sole placer scores one point.",
      "Bidding starts with the next active seat after the starter. Bids rise from one up to the total number of coasters placed, and passing leaves the auction.",
      "The last remaining bidder becomes challenger and must reveal their own coaster first; if it is a rose, they pick other stacks to reveal one coaster at a time.",
      "Reaching the bid in roses scores one point; revealing your own skull or a skull in another stack makes that stack's owner discard a chosen coaster face down.",
      "A player with no coasters left is eliminated, and the match ends at the point target or when only one player remains."
    ],
    controls: [
      "Tap Place coaster or Pass on your placement turn; the gold-outlined coaster in your hand is the next one you will place.",
      "Tap Bid 1 through Bid 4 to raise the auction, or Pass to leave the bidding; current bid and bid history sit in the centre panel.",
      "Tap Reveal coaster to flip the next coaster, or choose an opponent's stack button when you must pick a stack.",
      "When you must lose a coaster, tap one of your face-up coaster buttons in your hand to discard it face down.",
      "Tap Next round after the round summary to continue; your points and remaining coaster count update on your seat panel."
    ],
    advice: [
      "Placing a rose is safe, but passing lets a sole placer take a free point, so sometimes bluff a skull to deny it.",
      "Bidding high when your own placed coaster is a rose is risk-free: you can only score or make an opponent lose a coaster.",
      "If you passed placement, winning the bid is attractive because the first stack revealed belongs to an opponent.",
      "When forced to discard, drop your skull if you still hold it to remove all future skull risk from your hand.",
      "Track how many coasters each rival has left; fewer coasters means their hidden stack is less likely to hold three roses."
    ]
  }
};
