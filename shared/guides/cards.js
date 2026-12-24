export default {
  solitaire: {
    name: "Solitaire",
    family: "Cards & Dice",
    mode: "solo",
    aliases: ["klondike", "klondike solitaire", "card solitaire", "patience"],
    summary: "Classic Klondike solitaire: sort all 52 cards into four foundations, with Draw 1 or Draw 3 and limited or unlimited redeals.",
    rules: [
      "You play alone with a 52-card deck, seven tableau columns, four foundations, a stock, and a waste pile.",
      "Before dealing, choose Draw 1 or Draw 3 and Unlimited, 3, or 1 redeals in the Solitaire setup.",
      "Build each foundation up from Ace to King in one suit; move tableau cards in descending rank with alternating colors.",
      "Only a King can start an empty tableau column, and you can move a face-up descending sequence as a group.",
      "Click the stock to draw. When it is empty, click the recycle icon to flip the waste back if redeals remain.",
      "You win when all four foundations hold 13 cards; the deal ends as stuck when no legal move remains."
    ],
    controls: [
      "Pick Draw 1 or Draw 3 and Redeals (Unlimited, 3, or 1) in the Solitaire setup, then press Deal to start.",
      "Click the stock pile to draw; when the stock is empty, click the recycle icon to redeal the waste.",
      "Click the top waste card or any face-up tableau card to select it; a legal sequence moves together.",
      "Click a foundation pile or another tableau column to move the selected card or sequence there; click it again to cancel.",
      "Foundation piles only accept the next card up in the same suit, and empty tableau columns only accept a King."
    ],
    advice: [
      "Try to expose face-down tableau cards early, because flipping hidden cards gives you more moves.",
      "Keep an eye on empty columns: only a King can fill one, so clear a column when you have a King ready.",
      "On Draw 3, use the visible waste card and plan around the cards you bury behind it before drawing again.",
      "Save limited redeals for when your stock is truly stuck instead of recycling on every slim chance.",
      "If no move looks good, click a card to see where it can go; the game highlights legal sources for you."
    ]
  },

  euchre: {
    name: "Euchre",
    family: "Cards & Dice",
    mode: "euchre",
    aliases: ["euchre card game", "bowers", "euchre partners"],
    summary: "Four-seat partnership trick-taking with bowers, a 24-card deck, configurable AI or human seats, and a target usually set to 10.",
    rules: [
      "Euchre uses 24 cards (9 through Ace) and four seats: South, West, North, and East. South and North are partners.",
      "South is your seat. In Configure Table you can set West, North, and East as human or AI seats and pick target 5, 7, or 10.",
      "The dealer turns up a card. In round one, order it up or pass; in round two, name any suit except the turned-down suit as trump.",
      "The right and left bowers are the trump Jack and the other Jack of the same color; both outrank every other trump.",
      "If everyone passes and Stick the dealer is enabled, the dealer must name trump; otherwise the hand passes out. Allow lone hands and 2 or 4 loner points are setup options.",
      "You must follow the led suit if you can. The maker's team needs 3 of 5 tricks; taking 3 or 4 tricks scores 1, a march of 5 scores 2, and a euchre gives defenders 2.",
      "A lone hand sits the maker's partner out; a lone march scores 4 points by default. The first team to reach the target wins."
    ],
    controls: [
      "On your bid turn, click Order up (or the up card), click Pass, or tick Go alone before you choose.",
      "In round two, click a suit button to name trump; if the dealer is forced, choose from the remaining suits with no Pass button.",
      "As dealer after an order-up, click a card in your hand to pick up the up card and discard that card.",
      "Click a highlighted card in your hand to play it; only legal cards can be selected on your turn.",
      "If your partner goes alone, your hand is marked sitting out and the tricks continue without you.",
      "Follow the trick row, trump badge, dealer and maker chips, and team scoreboard to track the hand."
    ],
    advice: [
      "Count the bowers before bidding; holding the right bower or both bowers is a strong reason for you to take trump.",
      "When you order up, remember the up card goes to the dealer, so think about whether that helps your team.",
      "On defense, try to win a trick early and cash your side-suit Aces before the makers draw trumps.",
      "Remember the left bower counts as trump for following suit when you choose a card, even though its printed suit is the other color.",
      "Use Go alone when your hand can likely take all five tricks, but know that a failed lone bid still gives defenders 2."
    ]
  },

  hearts: {
    name: "Hearts",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["hearts card game", "queen of spades", "shooting the moon", "shoot the moon"],
    summary: "Four-seat Hearts against three AI opponents: avoid hearts and the queen of spades, or shoot the moon, before anyone reaches 50.",
    rules: [
      "You sit South against three AI opponents at West, North, and East; everyone starts at 0 and play ends when any score reaches 50.",
      "Each hand deals 13 cards. Passing rotates left, right, across, then hold; on passing hands, choose 3 cards to pass.",
      "The holder of the 2 of clubs leads the first trick. Follow suit if you can; on trick one you cannot play hearts or the queen of spades unless that is all you can play.",
      "Hearts cannot be led until one has been played (hearts are broken), unless your hand contains only hearts.",
      "Each heart is worth 1 point and the queen of spades is worth 13; the highest card of the led suit wins the trick.",
      "Shooting the moon means taking all 13 hearts and the queen of spades: you score 0 and every other seat gets 26.",
      "When any score reaches 50, the lowest total wins; tied low scores are broken by seat order, with South first."
    ],
    controls: [
      "During passing, click 3 cards one at a time to add them to your pass tray, then press Confirm pass.",
      "Click a highlighted card to play it on your turn; cards you cannot legally play are dimmed or disabled.",
      "Watch the pass-direction badge, hearts-broken badge, current trick, and each seat's score total.",
      "Check the last-trick banner and last-hand recap to see who took points or shot the moon."
    ],
    advice: [
      "Pass high spades and dangerous hearts early, especially the queen of spades, to reduce the points you might take.",
      "When you cannot follow suit, dump high cards or the queen of spades and try not to win a trick containing hearts.",
      "Keep low cards in several suits so you can duck tricks and stay flexible when hearts are finally led.",
      "If you are collecting every point, shoot the moon: take all hearts and the queen to give each rival 26 points.",
      "Watch scores near 50; your lowest total wins, so avoiding a big hand matters more than winning a single trick."
    ]
  },

  "gin-rummy": {
    name: "Gin Rummy",
    family: "Cards & Dice",
    mode: "two-seat",
    aliases: ["gin", "rummy", "gin rummy card game", "knock rummy"],
    summary: "Two-player Gin Rummy: draw, build melds, and knock with 10 or less deadwood, or go gin with zero deadwood.",
    rules: [
      "Each player gets 10 cards; the rest of the deck is a stock with one card turned up to start the discard pile.",
      "On your turn, draw the top stock card or the top discard, then discard one card; you hold 11 cards between draw and discard.",
      "Melds are sets of 3 or 4 cards of the same rank and runs of 3 or more consecutive cards in one suit; Aces are low only.",
      "Deadwood is the value of unmelded cards (Ace 1, 2 through 9 face value, 10/J/Q/K 10). You may knock only with 10 or less.",
      "Knock by discarding a card that leaves 10 or less deadwood. If the defender has equal or lower deadwood, they undercut you.",
      "A knock scores the deadwood difference, an undercut scores that difference plus 10, and gin with 0 deadwood scores 25.",
      "Each deal is a single hand with no layoff; if the stock runs out, the hand ends as a draw with no score."
    ],
    controls: [
      "Click Draw stock or Draw discard on your draw turn; the top card of the discard pile stays visible.",
      "Click a card in your hand to discard it, or press Knock (shown as Gin! when it leaves 0 deadwood).",
      "Knockable discard cards are highlighted during the discard step; melds are marked only when your hand has 10 cards.",
      "Use the status text to see whether you are in the draw or discard step and how many cards remain.",
      "Opponent cards stay face-down as counts; when the hand ends, the interface reports deadwood totals."
    ],
    advice: [
      "Aim to reduce your deadwood quickly by forming runs and sets, and throw high cards you cannot meld.",
      "Watch what your opponent picks up and discards; the discard pile is public and hints at what they need.",
      "Do not knock just because you can: a low knock lets the defender undercut you for extra points.",
      "Keep track of Aces and low cards for runs; pairs alone are not melds, so they stay as deadwood in your hand.",
      "Gin scores a flat 25 points, so consider playing on when a knock would leave you with weak deadwood."
    ]
  },

  "crazy-eights": {
    name: "Crazy Eights",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["crazy 8s", "crazy 8", "eights", "crazy eights card game"],
    summary: "Four-seat Crazy Eights against three AI opponents: match suit or rank, play an 8 as wild, and empty your hand first.",
    rules: [
      "You sit South against three AI seats; each player starts with 5 cards from a 52-card deck, and one non-8 card starts the discard pile.",
      "On your turn, play a card matching the current suit or the rank of the top discard, or play any 8 as a wild card.",
      "When you play an 8, choose the suit to continue; if that 8 empties your hand, you win immediately with no suit choice.",
      "If you have any playable card, you must play one and cannot draw; if no card is playable, draw the top card.",
      "If the drawn card is playable, you keep the turn and may play it; otherwise play passes to the next seat.",
      "When the draw pile is empty, the discards below the top card are reshuffled into a new draw pile.",
      "The first player to empty their hand wins; if neither pile can supply a draw, the only legal move is Pass."
    ],
    controls: [
      "Click a highlighted card in your hand to play it; unplayable cards are dimmed and disabled.",
      "Play an 8 and choose Clubs, Diamonds, Hearts, or Spades in the suit picker overlay.",
      "When you have no playable card, click the draw pile button; the status text tells you when to draw or pass.",
      "If the deck is exhausted and no one can play, click Pass when it appears beside the piles.",
      "Watch the discard pile, current-suit indicator, seat counts, and active-turn status around the table."
    ],
    advice: [
      "Save an 8 for when you need to change suits or dodge an awkward pile, but do not hold it forever.",
      "Dump high cards and off-suit cards early so your last few cards are easy matches.",
      "After an 8 is played, check the current-suit indicator; the printed suit on the discard no longer affects your plays.",
      "Before drawing, check whether you have a card matching the current suit or rank, because you must play if one exists.",
      "Watch opponents' card counts; when someone is low, steer the suit away from what they need so you keep control."
    ]
  },

  spades: {
    name: "Spades",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["spades card game", "trump spades", "partnership spades"],
    summary: "Four-seat partnership Spades against three AI players: bid tricks, follow suit, and race to 500 without piling up bags.",
    rules: [
      "You sit South and partner North; West and East are opponents. Spades are always trump and can be led at any time.",
      "Each seat bids 1 to 13 tricks, with no nil bids; your team's contract is the sum of your two bids.",
      "Follow the led suit if you can; otherwise play any card. Highest trump wins a trick, or else the highest card of the led suit.",
      "If your team takes at least its bid, you score 10 points per bid trick plus 1 point for each overtrick.",
      "Each overtrick adds a bag. When a team reaches 10 bags, it loses 100 points and 10 bags are removed.",
      "If your team falls short of its bid, you lose 10 points per bid trick and earn no bags for that hand.",
      "First team to 500 wins; if both reach 500 in the same hand, the higher score wins, with ties going to South and North."
    ],
    controls: [
      "On your bid, click a number from 1 to 13 in the bidding panel; all four seats bid before play begins.",
      "Click a highlighted card in your hand to play it when it is your turn; follow suit if you can.",
      "Watch the scoreboard for each team's score, contract, tricks won, and bag totals; trump is always spades.",
      "Click Next deal when a hand is complete and the hand summary is shown.",
      "Opponents' and partner's hands stay face-down as card counts; played cards show in the trick slots."
    ],
    advice: [
      "Do not overbid: each overtrick adds a bag, and ten bags cost your team 100 points.",
      "Count your sure tricks before bidding, especially high spades and Aces, rather than bidding on hope.",
      "On defense, try to win a trick early and cash your side-suit winners before the declaring team draws trumps.",
      "Coordinate with your partner by watching their bid and plays; your bids combine into one team contract.",
      "If your team is close to 10 bags, aim for your exact bid and avoid unnecessary overtricks."
    ]
  },

  cribbage: {
    name: "Cribbage",
    family: "Cards & Dice",
    mode: "two-seat",
    aliases: ["crib", "cribbage card game", "peg cribbage"],
    summary: "Two-player Cribbage to 121: discard to the crib, cut for the starter, peg to 31, then count hands and crib.",
    rules: [
      "Each player is dealt 6 cards and discards 2 face-down into the dealer's crib; the non-dealer cuts the deck for the starter.",
      "If the cut is a Jack, the dealer scores 2 for his heels immediately.",
      "Pegging alternates cards without the running count going over 31: 15 scores 2, 31 scores 2, pairs score 2, 6, or 12, and runs score their length.",
      "A Go or last card scores 1, but 31 already scores 2; if you cannot play without passing 31, click Go.",
      "Then show in order: non-dealer's hand, dealer's hand, and dealer's crib, each scored with the starter.",
      "Hand and crib scoring counts fifteens, pairs, runs, flushes, and his nobs; a hand flush is 4 (5 with starter) and a crib flush needs all 5.",
      "First player to reach 121 wins immediately, whether during the cut, pegging, or a show step."
    ],
    controls: [
      "Click two cards in your hand to discard to the crib; the status and discard counter show how many discards remain.",
      "On the cut, click Cut or Cut deck to turn up the starter card.",
      "During pegging, click a highlighted card that keeps the count at or under 31, or press Go when none fits.",
      "During the show, press Show hand or Show crib to score each step; the show log lists the points.",
      "Watch the peg count, current sequence, crib pile, go tags, and score pegs; opponent hands stay hidden until the show phase begins."
    ],
    advice: [
      "Discard cards that work poorly together, and avoid giving the dealer a crib with pairs or connected cards from your hand.",
      "Remember the dealer owns the crib, so as non-dealer focus on pegging well and keeping your hand strong.",
      "During pegging, look for 15s and 31s, but avoid setting up a pair or run for your opponent.",
      "Keep connected cards and fifteens in your hand, and remember a Jack matching the starter suit adds his nobs.",
      "Near 121, count the points you are guaranteed; a single peg can end the game before the show."
    ]
  },

  dominoes: {
    name: "Dominoes",
    family: "Cards & Dice",
    mode: "two-seat",
    aliases: ["domino", "draw dominoes", "double six", "double-six dominoes"],
    summary: "Two-player draw Dominoes with a double-six set: match open ends, empty your hand, and race to 100 points.",
    rules: [
      "The double-six set has 28 tiles; each player draws 7 and the remaining 14 tiles form the boneyard.",
      "The first tile may be any tile from your hand; after that, match an open left or right end with the same value.",
      "If a tile matches both ends, both plays are legal; when the two open ends are equal, only one placement is offered.",
      "If you have a playable tile you must play it; otherwise draw from the boneyard, and you may keep drawing until one works.",
      "If the boneyard is empty and you still cannot play, click Pass. Two consecutive passes make the deal blocked.",
      "Emptying your hand wins the deal and scores the pips left in your opponent's hand.",
      "A blocked deal goes to the lower remaining pip count, scoring the difference; the match ends when a player reaches 100."
    ],
    controls: [
      "Click a highlighted tile in your hand to play it; if both ends work, choose Left or Right in the side chooser.",
      "Click Draw to take a tile from the boneyard when no tile in your hand is playable.",
      "Click Pass once the boneyard is empty and you still have no playable tile; two passes end a blocked deal.",
      "Watch the open-end badges, chain tiles, boneyard count, and both scores at the top of the table.",
      "Click Next deal after a deal ends to start the next one with the scores carried over."
    ],
    advice: [
      "Play doubles early while they are easy to match, and keep a tile that fits either end when you can.",
      "Track the open ends and count high-pip tiles you have seen before deciding which end to close.",
      "If you cannot play, draw until you get a match; remember that drawing keeps your turn.",
      "When a deal looks blocked, the lower pip count wins, so dumping high-pip tiles helps you even without going out.",
      "Save a versatile tile for later so you are less likely to get stuck drawing from the boneyard."
    ]
  },

  yacht: {
    name: "Yacht",
    family: "Cards & Dice",
    mode: "two-seat",
    aliases: ["yahtzee", "yacht dice", "dice yacht", "yahtzee style dice game"],
    summary: "Two-player Yacht dice race: roll five dice up to three times, fill 13 categories, and beat your opponent's total.",
    rules: [
      "Each player has a 13-category scorecard; you and your opponent take turns rolling five dice up to three times.",
      "After a roll you may hold any dice and reroll the rest; after your third roll you must choose an unused category.",
      "Upper section: Ones through Sixes score the sum of matching dice; reach 63 upper points for a 35 point bonus.",
      "Lower section: 3 of a Kind and 4 of a Kind score all dice; Full House 25, Small Straight 30, Large Straight 40, Yacht 50, and Chance all dice.",
      "You may score a category after any roll, even before using all three rolls.",
      "Both scorecards and dice are public; the game ends when both cards are full, and the higher total wins.",
      "Any unused category can be scored as zero when the dice do not fit, so plan your card ahead."
    ],
    controls: [
      "Click Roll dice on your turn; the first roll always rolls all five dice.",
      "After rolling, tap a die to hold it for the next roll; tap Roll again to reroll the unheld dice.",
      "Click any unused category on your scorecard after at least one roll to score it and pass the turn.",
      "Unused rows on your card preview the points your current dice would score before you commit.",
      "After the third roll, choose a category; both scorecards and the running totals stay visible.",
      "A turn ends when you score a category, even if you still had rolls left."
    ],
    advice: [
      "Aim for the 63 upper-section total early so you do not have to scramble for the 35 point bonus at the end.",
      "Use low-value or zero slots on tough rolls for numbers you are unlikely to complete later.",
      "Yacht and large straight are rare, so keep your upper and full house plans safe instead of chasing them.",
      "Hold matching dice or straight pieces, and remember you can score after any roll, not just the third.",
      "Watch your opponent's card to see which categories they have filled and which totals they need."
    ]
  }
};
