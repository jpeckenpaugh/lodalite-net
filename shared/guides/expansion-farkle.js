export default {
  "farkle": {
    name: "Farkle",
    family: "Cards & Dice",
    mode: "two-seat",
    aliases: ["farkle", "six dice", "ten thousand", "10000", "push your luck dice"],
    summary: "Push your luck with six dice: keep scoring dice, reroll the rest, and bank before a farkle wipes out your turn. First to 10,000 wins.",
    rules: [
      "Each turn rolls six dice. Tap scoring dice to keep, then reroll the rest, or bank the points you have set aside.",
      "Single 1 scores 100 and single 5 scores 50; three 1s score 1,000 and three 2s through 6s score face x 100.",
      "Four of a kind is 1,000, five of a kind is 2,000, and six of a kind is 3,000; a kind group does not add triple plus singles.",
      "Straight 1-6 scores 1,500, three pairs score 1,500, and two triplets score 2,500; six-die specials beat per-face totals.",
      "If a roll has no scoring dice it is a farkle: the turn score is lost and the turn passes; kept dice never recombine with later rolls.",
      "Keep all six dice to trigger hot dice: all six are released and you may roll all six again or bank. Bank scores the best score of the active roll.",
      "First to reach the target (10,000 by default) wins immediately on a bank; banking before the target passes the turn."
    ],
    controls: [
      "On your turn, tap the highlighted scoring dice you want to keep; tap again or press Clear to remove them.",
      "Press Roll dice to roll all six, or Roll N dice to keep the selected scoring set and reroll the rest.",
      "Press Bank to score the shown turn points; during hot dice you can also bank before rolling all six again.",
      "The scoring guide lists every combination, the strip shows this turn's bankable points, and the target bar tracks both scores.",
      "When it is not your turn or you are spectating, dice and scores stay visible but the Roll, Bank and dice buttons are disabled."
    ],
    advice: [
      "Do not keep a lone 2, 3, 4 or 6: only 1s, 5s, triples or bigger groups, and six-die specials can be set aside.",
      "Bank earlier when only one or two dice remain, because the risk of a farkle rises sharply with fewer dice.",
      "Look for three pairs, a 1-6 straight, or two triplets before locking in a lower-scoring selection.",
      "On hot dice all six dice are live again, so weigh rolling for more against protecting a healthy turn total.",
      "Near the target, banking to win immediately beats chasing extra points, and the AI banks when it can finish."
    ]
  }
};
