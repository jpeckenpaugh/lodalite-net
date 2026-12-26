export default {
  battleship: {
    name: "Battleship",
    family: "Classic",
    mode: "two-seat",
    aliases: ["battleship", "battleships", "naval battle", "sea battle", "sink the fleet", "warship"],
    summary: "Fire at enemy waters on two 10x10 grids and sink all five ships before your rival sinks yours.",
    rules: [
      "Each player gets a 10x10 grid and a randomly placed fleet: Carrier (5), Battleship (4), Cruiser (3), Submarine (3), and Destroyer (2).",
      "Fleets are placed automatically; ships cannot overlap but may touch, and your own fleet is shown on the left board while enemy ships stay hidden.",
      "On your turn, click one unshot cell in Enemy waters to fire; a hit does not grant an extra shot, so turns alternate after every shot.",
      "A shot is marked miss, hit, or sunk; when a ship takes all its hits, its cells and name are revealed.",
      "The first player to hit all 17 cells of the enemy fleet and sink all five ships wins."
    ],
    controls: [
      "Click any unshot cell in the Enemy waters grid on your turn to fire there; already-shot cells are disabled.",
      "Use your own fleet board on the left to check each ship's hits and see which ships are still afloat.",
      "Watch the status line and last-shot readout for hit, miss, and sunk results between turns.",
      "Hover or focus cells to hear their coordinates from A1 to J10; sunk ships are listed with the enemy fleet count."
    ],
    advice: [
      "Fire in a checkerboard pattern at first; ships at least two cells long cannot hide entirely on one color.",
      "Once you get a hit, probe the four adjacent cells to find the ship's direction and finish it off.",
      "Keep track of which ship lengths are still afloat so you know when a hit must belong to a large ship.",
      "Remember that hits do not give bonus shots, so every shot is a trade; avoid wasting turns on clustered misses."
    ]
  },
  "liars-dice": {
    name: "Liar's Dice",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["liar's dice", "liars dice", "liars-dice", "liar dice", "dudo", "perudo", "bluff dice", "dice bluffing"],
    summary: "Bluff and challenge bids on hidden dice at a four-seat table: you play South against three AI rivals, each starting with five dice.",
    rules: [
      "You play South against three AI rivals (West, North, East); everyone starts with five dice, and ones are not wild in this variant.",
      "Each round all active players roll their remaining dice, then bid on how many dice across the whole table show a chosen face from 1 to 6.",
      "A bid must be strictly higher than the last: raise the quantity with any face, or keep the quantity and raise the face.",
      "Instead of bidding, you can challenge the current bid; all active dice are revealed and counted for the bid's face.",
      "If the table shows at least the bid quantity, the bidder wins and the challenger loses a die; otherwise the bidder loses a die.",
      "Players at zero dice are out; the last player with dice wins, and the next round starts with the next active seat clockwise."
    ],
    controls: [
      "On your turn, set the bid quantity with the minus and plus buttons, then pick a face from 1 to 6.",
      "Click Bid to send the shown quantity and face, or click Challenge when a bid exists to call the bluff.",
      "Your own dice show face-up at the bottom; rivals' dice stay hidden until a challenge reveals the round.",
      "Use the current-bid panel and bid history to see what has been called and by whom.",
      "After a challenge, check the reveal panel to see each active hand and who lost a die."
    ],
    advice: [
      "Start from your own dice: if you hold several of a face, bidding on that face is safer than guessing.",
      "Ones count only as ones here, so do not treat them as wild cards when you estimate totals.",
      "Challenge when the bid climbs past what the total dice in play and your own hand make believable.",
      "Watch each rival's remaining dice count; losing dice shrinks the pool and makes tall bids riskier.",
      "You can open on any face and quantity, so a modest honest bid can keep pressure on the next player."
    ]
  },
  "word-hunt": {
    name: "Word Hunt",
    family: "Word & Hidden",
    mode: "two-seat",
    aliases: ["word hunt", "boggle", "word search", "letter hunt", "word find", "find words", "grid words"],
    summary: "Take turns typing words you can trace on a shared 4x4 letter grid; longer words score more, and the highest total wins.",
    rules: [
      "Both players share one 4x4 grid of letters and alternate turns after each found word.",
      "Words must be 3 to 8 letters from the game's English dictionary; you can bend through all eight neighboring cells but cannot reuse a cell in one word.",
      "Scoring by length: 3 letters is 1 point, 4 is 2, 5 is 3, 6 is 5, and 7 or 8 letters is 7.",
      "A word can be claimed only once; it must be on the grid and not already in the Found words list.",
      "The game ends when no unfound grid words remain or after 24 words, and the higher score wins with ties drawn."
    ],
    controls: [
      "Type a word into the entry box and press Enter or click Find to submit it; input is uppercased automatically.",
      "The found words list shows each word and its points, color-coded by which player found it; the two scores sit beside the board.",
      "The entry box and Find button are active only on your turn when legal words remain.",
      "Check the status line for moves left, whose turn it is, and the final result."
    ],
    advice: [
      "Hunt for longer words first: a 6-letter word is worth 5 points, while three 3-letter words are worth only 3.",
      "Trace paths through vowels and common endings such as -ED, -ER, and -ING to spot longer words.",
      "Scan the grid before typing; a word must be connected by adjacent cells and cannot repeat a cell.",
      "Grab high-value words before your opponent does, since each word can only be found once.",
      "If no long word appears, take a sure 3- or 4-letter word rather than passing up points."
    ]
  },
  mastermind: {
    name: "Mastermind",
    family: "Solo",
    mode: "solo",
    aliases: ["mastermind", "code breaker", "codebreaker", "peg code", "color code", "bulls and cows"],
    summary: "Crack a hidden four-peg color code in ten guesses using exact-position and wrong-position feedback.",
    rules: [
      "A secret code of four pegs is chosen from six colors (Coral, Gold, Teal, Azure, Violet, Ivory); colors may repeat.",
      "You have up to 10 guesses; each guess must fill all four positions.",
      "Feedback gives exact pegs (right color, right spot) and misplaced pegs (right color, wrong spot), with duplicates matched only once.",
      "A guess with four exact pegs wins immediately; after 10 wrong guesses the hidden code wins.",
      "The secret stays hidden until the game ends, when it is revealed on the board."
    ],
    controls: [
      "Click a color in the palette to add it to the next empty slot of Your guess; repeat colors as needed.",
      "Click a filled slot to remove that peg, or use Backspace to remove the last peg and Clear to reset the draft.",
      "Click Submit guess when all four slots are filled to score the guess.",
      "Read the guess history: dark exact markers and light misplaced markers show each guess's feedback.",
      "Check the guesses-left counter and the feedback legend beside the board."
    ],
    advice: [
      "Open with four different colors to learn which colors belong in the code without duplicated feedback.",
      "Use exact pegs as anchors and test new colors in the remaining slots one at a time.",
      "If a guess gets no exact or misplaced pegs, none of those colors are in the code; eliminate them.",
      "When you know a color is present but not where, move it to a different slot before adding new colors.",
      "Keep notes from the history; repeated colors can hide how many copies the secret holds."
    ]
  },
  "mahjong-solitaire": {
    name: "Mahjong Solitaire",
    family: "Solo",
    mode: "solo",
    aliases: ["mahjong solitaire", "mahjong", "mahjongg", "turtle mahjong", "mahjong turtle", "shanghai", "tile matching"],
    summary: "Match pairs of free tiles to clear the classic 144-tile turtle layout layer by layer.",
    rules: [
      "The board is the classic 144-tile turtle in five layers, using 36 tile kinds with four copies each, including suits, winds, dragons, flower, and season.",
      "A tile is free when nothing covers it from a higher layer and its left or right side is open.",
      "Select two free tiles of the same kind to remove the pair; the pair must match exactly, so different suits do not match.",
      "Blocked tiles are disabled and cannot be selected until neighboring tiles are removed.",
      "Clear all 144 tiles to win; if tiles remain but no matching free pair exists, the board is stuck.",
      "Every generated board is built to be solvable, but a wrong pair choice can still leave you stuck."
    ],
    controls: [
      "Tap a free tile to select it; matching free tiles are highlighted when a selection is active.",
      "Tap a second free tile of the same kind to remove the pair; if it does not match, the selection moves to the new tile.",
      "Tap the selected tile again to deselect it.",
      "Use the footer legend to see how many free tiles and legal pairs remain on the board."
    ],
    advice: [
      "Look at the top layers first; clearing capstones opens tiles underneath and creates new free pairs.",
      "Prioritize pairs that free long rows or isolated tiles instead of matching the first pair you see.",
      "Avoid removing a pair that opens only one side while another move opens several new tiles.",
      "Keep an eye on the remaining tile count and legal pair count so you notice when options are shrinking.",
      "If two matching pairs are available, compare what each removal unlocks before choosing."
    ]
  },
  "peg-solitaire": {
    name: "Peg Solitaire",
    family: "Solo",
    mode: "solo",
    aliases: ["peg solitaire", "english peg solitaire", "solitaire peg board", "hi-q", "pegs", "cross solitaire"],
    summary: "Jump pegs on an English 33-hole cross board until only one peg remains.",
    rules: [
      "The board is the English cross with 33 holes; it starts with 32 pegs and only the center hole empty.",
      "A move jumps a peg orthogonally over an adjacent peg into the empty hole two steps away, removing the jumped peg.",
      "Jumps only go up, down, left, or right; diagonal jumps are not allowed.",
      "The game ends when one peg remains (cleared) or when more than one peg remains and no jumps are left (stuck)."
    ],
    controls: [
      "Tap a glowing peg that has a legal jump to select it; its possible landing holes are highlighted.",
      "Tap a highlighted landing hole to make the jump and remove the jumped peg.",
      "Tap the selected peg again to deselect, or tap another legal source peg to switch selection.",
      "Check the footer for pegs left, legal jumps available, and the hint text."
    ],
    advice: [
      "Try to leave the center open early and work from the edges inward; isolated pegs are hard to clear.",
      "Plan two or three jumps ahead: every jump removes one peg, so each move should open future jumps.",
      "Keep pegs connected in the arms of the cross; splitting them into lonely groups usually ends in a stuck board.",
      "A classic goal is to finish with one peg in the original center hole; see if you can leave it there.",
      "If a move leaves no legal jumps, the board ends at once, so check highlighted destinations before committing."
    ]
  },
  sudoku: {
    name: "Sudoku",
    family: "Solo",
    mode: "solo",
    aliases: ["sudoku", "number place", "logic grid", "9x9 puzzle", "sudoku puzzle"],
    summary: "Fill a 9x9 grid so every row, column, and 3x3 box contains the digits 1 through 9 without repeats.",
    rules: [
      "The puzzle is a standard 9x9 Sudoku with a unique solution; givens are fixed and cannot be changed.",
      "Fill each empty cell with a digit from 1 to 9 so no digit repeats in its row, column, or 3x3 box.",
      "Moves that conflict with an existing digit in the same row, column, or box are rejected.",
      "Regular puzzles start with 32 clues; Easy uses 42 clues and Pro uses 27.",
      "The game is solved when the grid matches the unique solution; wrong entries are marked as incorrect so you can erase them."
    ],
    controls: [
      "Click a non-given cell once to select it, and click it again to deselect.",
      "With a cell selected, click a number from 1 to 9 on the number pad to place it.",
      "Click Erase to clear a digit you entered in the selected cell.",
      "The number pad shows how many of each digit remain, and selecting a cell highlights its row, column, and box.",
      "Check the filled counter for progress toward 81 and look for entries marked as incorrect."
    ],
    advice: [
      "Scan rows, columns, and boxes for digits that can only go in one cell before guessing.",
      "Select a cell and look at the remaining count on the number pad to see which digits are nearly placed.",
      "Use the peer highlights around your selected cell to spot conflicts and blocked digits.",
      "If a digit looks wrong, erase it before continuing; clean mistakes keep later deductions reliable.",
      "On harder boards, solve one box at a time and return to stalled cells after placing more digits."
    ]
  },
  "word-duel": {
    name: "Word Duel",
    family: "Word & Hidden",
    mode: "two-seat",
    aliases: ["word duel", "scrabble", "word scrabble", "crossword duel", "word building", "tile words", "word game"],
    summary: "Build crossword words from a hidden seven-tile rack on a 15x15 board with premium squares and bingo bonuses.",
    rules: [
      "Play on a 15x15 board with standard letter values and premium squares (DL, TL, DW, TW); the center is a double-word square.",
      "Each player has a hidden seven-tile rack drawn from 98 tiles; there are no blank tiles in this version.",
      "The first play must cover the center square; every later play must connect orthogonally to tiles already on the board.",
      "Place tiles in one row or one column with no gaps, and every word formed must be a 3–8 letter word from the game's comprehensive English dictionary (including plurals).",
      "Score letter points plus premium squares on the words you form, and earn a 50-point bingo for playing all seven rack tiles.",
      "You may Pass; the game ends when the bag is empty and a rack empties, two passes occur in a row, or no legal plays remain.",
      "Highest score wins and equal scores draw."
    ],
    controls: [
      "Click a tile on your rack, then click an empty board square to stage it there; repeat for each tile in the play.",
      "Click a staged tile on the board to take it back, or use Undo to remove the last one and Clear to reset.",
      "Watch the preview line for the words and score; click Play when the staged tiles form a legal play.",
      "Click Pass to skip your turn; the opponent's rack is shown only as a hidden count.",
      "Use the board labels DL, TL, DW, and TW to plan premium squares before staging."
    ],
    advice: [
      "Save high-value letters for double- or triple-letter squares and try to hook them onto double- or triple-word squares.",
      "Start with a strong word through the center double-word square to get an early lead.",
      "Look for parallel plays that form two or three short words at once; every crossing word scores.",
      "If you can use all seven rack tiles, the 50-point bingo is often worth more than a cautious short play.",
      "Keep a vowel or common letter ready so you can connect to the board when your rack looks awkward."
    ]
  },
  coup: {
    name: "Coup",
    family: "Cards & Dice",
    mode: "local-four",
    aliases: ["coup", "coup card game", "coup the card game", "bluffing card game", "influence card game", "role bluffing"],
    summary: "Bluff your way through a four-seat influence card game: you play South against three AI rivals to be the last player with cards.",
    rules: [
      "You play South against three AI rivals (easy, regular, and pro); each player starts with 2 coins and 2 hidden influence cards.",
      "There are 15 cards, three each of Duke, Assassin, Captain, Ambassador, and Contessa; cards you lose are revealed publicly.",
      "On your turn choose an action: Income (+1 coin), Foreign Aid (+2, blockable by Duke), Tax (+3, claims Duke), or an action costing coins.",
      "Assassinate costs 3 and claims Assassin to remove a target's influence (they may block with Contessa); Steal claims Captain to take up to 2 coins (blockable by Captain or Ambassador).",
      "Exchange claims Ambassador to draw 2 cards, keep the same number as your hand, and return the rest; Coup costs 7 coins and removes one influence with no block.",
      "A claimed role can be challenged by any other living player; if true the challenger loses an influence, and if false the actor loses one and the action is cancelled.",
      "With 10 or more coins you must play Coup; lose both influence cards and you are eliminated, and the last player remaining wins."
    ],
    controls: [
      "Click an action button for untargeted plays, or click Coup, Assassinate, or Steal and then a highlighted opponent's Target button.",
      "During challenge windows click Challenge or Pass; during block windows click Block with Duke, Contessa, Captain, or Ambassador, or Pass.",
      "When you must lose influence, click one of your own face-up cards to reveal and discard it.",
      "For an Ambassador exchange, click the cards you want to keep and then click Keep 1 card or Keep 2 cards.",
      "Your own influence cards are visible on your seat; rivals' cards stay face-down until revealed in the public log."
    ],
    advice: [
      "Bluff only when the payoff is worth the risk; a failed challenge or block can cost you an influence card.",
      "Watch coin totals: an opponent near 7 coins can Coup someone, and at 10 coins a Coup is forced.",
      "Challenge expensive or suspicious claims, but remember that a truthful challenge costs you a card instead of saving one.",
      "Foreign Aid is safe from challenges but open to a Duke block, so use it when you want steady coins.",
      "Keep track of revealed cards and the public log; three copies of each role means some bluffs become obvious."
    ]
  }
};
