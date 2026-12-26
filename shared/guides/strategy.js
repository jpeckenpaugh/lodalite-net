export default {
  backgammon: {
    name: "Backgammon",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["backgammon", "tric-trac", "tavli", "dice racing"],
    summary: "Roll two dice, race all 15 checkers around the 24-point board into your home board, and bear them off before your rival.",
    rules: [
      "Seats are South and North, each with 15 checkers; South moves first from the high points toward point 1.",
      "Roll two dice each turn and play each die as a checker move; doubles give you four moves.",
      "A checker on the bar must re-enter in the opponent's home board before any other checker can move.",
      "Landing on a single opposing blot sends it to the bar; two or more opposing checkers block a point.",
      "Once all 15 checkers are in your home board and the bar is empty, bear them off using exact or allowed overshoot dice.",
      "The first seat to bear off all 15 checkers wins; Lodalite has no doubling cube or gammon scoring."
    ],
    controls: [
      "Click Roll to roll the dice, then click a die face to pick which die to play.",
      "Click a checker on a point or the bar to select it, then click a highlighted destination point or the off tray.",
      "Use the highlighted off tray button to bear a checker off when you are allowed to.",
      "Click a selected checker or die again to adjust your selection; unplayable dice are disabled."
    ],
    advice: [
      "Try to keep two or more checkers together on a point so your opponent cannot hit a blot.",
      "Bring checkers home steadily and avoid leaving single blots in your opponent's home board.",
      "Enter checkers from the bar as soon as you can; they block all other moves until they are back.",
      "Remember that doubles give four moves, so plan both dice before moving a checker.",
      "Use all legal moves when possible; wasted pips can cost you the race."
    ]
  },
  go: {
    name: "Go",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["go", "weiqi", "wei-chi", "baduk", "igo", "9x9 go"],
    summary: "Place stones on a 9x9 board to surround territory and capture opposing groups, with area scoring and 5.5 komi for White.",
    rules: [
      "Black moves first on a 9x9 grid of intersections, and turns alternate placing one stone on an empty point.",
      "Stones are captured when their orthogonally connected group has no liberties left.",
      "Suicide is illegal unless the placement captures at least one opposing stone first.",
      "Simple ko forbids recreating the board position that existed immediately before your opponent's last move.",
      "Two consecutive passes end the game; area scoring counts stones on the board plus empty territory bordered by one color only.",
      "White receives 5.5 komi; Black wins if Black's area is greater, otherwise White wins."
    ],
    controls: [
      "Click any empty intersection to place a stone; only legal points are enabled on your turn.",
      "Press Pass to give up your turn; two passes in a row finish the game and reveal the score.",
      "The HUD shows whose turn it is, the consecutive pass count, and captures by each color.",
      "When the game ends, the status area and board show the final area scores and winning color."
    ],
    advice: [
      "On 9x9, corners and edges are efficient places to build territory early.",
      "Keep groups connected and watch their liberties so your stones do not get captured.",
      "Try to surround empty territory while keeping your own groups safe.",
      "If a ko fight is confusing, remember you cannot immediately repeat the previous board position.",
      "Pass only when you are happy with the final position; two passes end the game."
    ]
  },
  pentago: {
    name: "Pentago",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["pentago", "twist five", "five in a row twist", "rotating five"],
    summary: "Place a marble on the 6x6 board, rotate one 3x3 quadrant, and be first to line up five marbles in any direction.",
    rules: [
      "Gold moves first against Teal; each turn you place one marble on an empty cell and then rotate one 3x3 quadrant.",
      "Rotations are 90 degrees clockwise or counter-clockwise; you cannot skip the rotation or place on an occupied cell.",
      "After the rotation, any five consecutive marbles in a row, column, or diagonal wins.",
      "If your rotation gives both players five in a row, the mover wins; if only your opponent has five, your opponent wins.",
      "If the board fills with no five in a row, the game is a draw."
    ],
    controls: [
      "During the place phase, click a highlighted empty cell to place your marble.",
      "During the rotate phase, click the clockwise or counter-clockwise button on a quadrant to turn it.",
      "Hover highlights show where a marble will land, and the winning five-piece line is highlighted when the game ends.",
      "The status line tells you whether to place a marble or rotate a quadrant."
    ],
    advice: [
      "Before you rotate, check whether your move gives your opponent five in a row.",
      "Rotating a quadrant can move your own marbles into a line or break your opponent's threat.",
      "Keep marbles near quadrant borders so rotations can shift them into new lines.",
      "Watch all four directions, including diagonals, when you check for five.",
      "It is often worth spending a move to block an opponent's four-in-a-row threat."
    ]
  },
  quoridor: {
    name: "Quoridor",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["quoridor", "wall maze", "pawn and walls", "quoridor board game"],
    summary: "Race your pawn from one side of the 9x9 board to the far row while placing walls to slow your opponent; South moves first.",
    rules: [
      "South starts at the bottom center and races to row 0; North starts at the top center and races to row 8; South moves first.",
      "On your turn, either move your pawn one orthogonal step or place one of your 10 walls, not both.",
      "Walls sit on grid lines between cells: H walls block vertical movement and V walls block horizontal movement.",
      "Walls cannot overlap or cross, and every placement must leave both players a path to their goal row.",
      "A pawn can jump straight over an adjacent opponent pawn; if that landing is blocked, it may sidestep diagonally beside it instead.",
      "The first pawn to reach its goal row wins immediately."
    ],
    controls: [
      "Click a highlighted dot to move your pawn to that adjacent or jumpable cell.",
      "Click H wall or V wall in the toolbar, then click a glowing anchor to place that wall; click the active orientation again to cancel.",
      "Placed walls appear as bars between cells, and the last move is highlighted.",
      "The player cards show how many walls each seat has left."
    ],
    advice: [
      "Save some walls for the endgame instead of spending them all early.",
      "Try to place walls that force your opponent to take a longer path while your own route stays short.",
      "Think about both players' routes: a wall that helps you might block your own pawn too.",
      "When pawns meet, jumping straight over can gain a step; sidestep only when the straight jump is blocked.",
      "Keep an eye on the center lanes; small blocks there can decide a close race."
    ]
  },
  quarto: {
    name: "Quarto",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["quarto", "quarto board game", "give a piece game", "four attributes game"],
    summary: "Give a piece to your opponent, place the piece you are handed on the 4x4 board, and make four in a row sharing one attribute.",
    rules: [
      "Every piece has four attributes: light or dark, round or square, hollow or solid, and short or tall, making 16 unique pieces.",
      "On your turn to choose, pick one remaining piece from the tray and hand it to your opponent.",
      "On your turn to place, put the given piece on any empty cell of the 4x4 board.",
      "If a row, column, or diagonal of four pieces shares at least one attribute, the player who placed the fourth piece wins.",
      "After you place without winning, you immediately choose the next piece for your opponent.",
      "If all 16 cells fill with no winning line, the game is a draw."
    ],
    controls: [
      "Click a piece in the piece tray to give it to your opponent.",
      "Click a highlighted cell on the 4x4 board to place the piece in your hand.",
      "The panel above the board shows which piece you have been given and the turn phase.",
      "Read the piece labels to check color, shape, fill, and height; the winning line is highlighted at the end."
    ],
    advice: [
      "Look for lines that already have three pieces sharing a feature before you place.",
      "When choosing a piece, avoid giving your opponent a piece that completes a line.",
      "Check all ten lines: four rows, four columns, and two diagonals.",
      "Use piece labels if you are unsure what attributes a piece has.",
      "Early on, place pieces that share few attributes with neighbors so they are hard to group."
    ]
  },
  set: {
    name: "Set",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["set", "set card game", "sets", "pattern cards"],
    summary: "Find three cards on the shared board that match or differ in every feature, and score more sets than your opponent.",
    rules: [
      "Each card has four features: number (one to three), color (red, green, purple), shade (solid, striped, open), and shape (diamond, squiggle, oval).",
      "A set is three cards where each feature is all the same or all different across the three cards.",
      "The shared board starts with 12 cards; if no set exists, 3 more cards are added until a set appears or the deck runs short.",
      "When you find a set, the three cards are removed, you score 1 point, and 3 replacements are drawn if possible.",
      "If the new board has no set, extra cards are added in groups of three; if the deck has fewer than three cards left, the game ends.",
      "Higher score wins; a tie is a draw."
    ],
    controls: [
      "Click cards to select them; a legal third card submits the set automatically, and Clear deselects all selected cards.",
      "Invalid triples stay selected with a Not a set message so you can change one card.",
      "Each card label describes all four features, and the HUD shows both scores and sets found."
    ],
    advice: [
      "Pick one feature first and check whether the three cards share it or all differ.",
      "If two cards match in a feature, the third card must match them in that feature.",
      "If two cards differ in a feature, the third must use the third value for that feature.",
      "Scan for shapes, shades, and colors you see only once; they often pair with a set.",
      "Take your time: no points are lost for thinking, so check every feature before submitting."
    ]
  },
  mancala: {
    name: "Mancala",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["mancala", "kalah", "sowing game", "mancala kalah"],
    summary: "Sow stones from your six pits around the ring into stores, capture when you land in an own empty pit, and collect the most stones.",
    rules: [
      "Each player has six pits with 4 stones each and a store; South moves first and sowing runs counter-clockwise around the ring.",
      "Click a non-empty pit on your side; its stones are sown one per pit around the ring, skipping your opponent's store.",
      "If your last stone lands in your own store, you get an extra turn.",
      "If your last stone lands in an empty pit on your own side, you capture that stone plus all stones in the opposite pit into your store.",
      "When one player's pits are all empty after a move, the other player sweeps the remaining stones into their store and the game ends.",
      "The player with more stones in their store wins; equal totals are a draw."
    ],
    controls: [
      "Click any highlighted non-empty pit on your side of the board to sow its stones.",
      "The board updates stone counts after each sow, and the HUD reports extra turns and captures.",
      "Store totals appear beside the board and update after every move."
    ],
    advice: [
      "Try to finish a move in your own store to earn an extra turn.",
      "Set up captures by emptying a pit and landing there when the opposite pit has stones.",
      "Keep an eye on how many stones are left in your opponent's pits, not just your own.",
      "Building up your store is valuable, but do not leave easy captures for your opponent.",
      "Plan extra turns ahead so you can chain moves and protect your stones."
    ]
  },
  "chinese-checkers": {
    name: "Chinese Checkers",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["chinese checkers", "chinese chequers", "star checkers", "marble checkers"],
    summary: "Move pegs across the 121-hole star by stepping or chaining jumps to fill the opposite triangle. Play 2-6 player free-for-all or team scenarios vs up to 5 AI.",
    rules: [
      "In 2P Classic, Teal starts in the bottom triangle and Gold in the top; Teal moves first and each side has 10 pegs.",
      "Lobby scenarios include 3P and 4P free-for-all, 4P 2v2 Side Swap or Opposite Partners, 6P free-for-all, 6P 2v2v2 Pairs and 6P 3v3 Teams; 6P modes default to 6 pegs with a 10-peg option.",
      "On a turn, move one peg by a single adjacent step into an empty hole, or by a chain of jumps over adjacent pegs.",
      "A jump chain can change direction between hops as long as each hop passes over a peg and lands in an empty hole.",
      "Only one peg moves per turn; there are no captures and pegs never leave the board.",
      "Swap rule: once you have a peg in your destination triangle, if an opposing peg blocks a hole there you can swap one of your outside pegs with that blocker.",
      "The first player to fill all holes of the opposite triangle takes 1st place and the others keep playing for 2nd, 3rd and later places; a team wins when every teammate is home."
    ],
    controls: [
      "In the lobby, pick a scenario and peg count, then click Play vs AI; you control seat 0 while the other seats are AI.",
      "Click one of your movable pegs to select it, then click a highlighted destination hole to move or jump.",
      "Click the selected peg again to cancel the selection.",
      "The board rotates so your starting triangle sits at the bottom, the last move's path is highlighted, and your goal triangle is tinted.",
      "The HUD shows every player's progress and whose turn it is during play and the final move count when the game ends."
    ],
    advice: [
      "Build small ladder shapes so your pegs can hop over each other across the board.",
      "Prefer long chained jumps over single steps whenever you can.",
      "Keep a peg near the center as a stepping stone for others to jump over.",
      "Do not block your own starting triangle; move pegs out in a steady order.",
      "Move front pegs first, fill the far triangle without trapping the last ones, and in team games leave an exit lane for your partner."
    ]
  },
  hive: {
    name: "Hive",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["hive", "hive game", "hex bug game", "insect chess"],
    summary: "Place and move insect tiles around the hive to surround your opponent's Queen Bee before they surround yours.",
    rules: [
      "Each player has 11 tiles: 1 Queen Bee, 2 Spiders, 2 Beetles, 3 Grasshoppers, and 3 Soldier Ants; Gold moves first.",
      "The first tile is placed in the center, and every later tile must touch an existing tile while the whole hive stays connected.",
      "Your Queen Bee must be placed on or before your fourth placement; after three placements without it, you must place it.",
      "Queen moves one step; Beetle moves one step and can climb onto or off the hive; Grasshopper jumps in a line; Spider moves exactly three steps; Ant moves any number of steps.",
      "After lifting a tile, the remaining hive must stay connected, and only Beetles may move onto occupied hexes.",
      "A Queen Bee with all six neighboring hexes occupied is surrounded; surrounding the enemy Queen wins, and if no legal move exists the game is a draw.",
      "A 200-move safety limit ends a long game as a draw."
    ],
    controls: [
      "Click a tile in your hand or a movable tile on the hive to select it, then click a highlighted destination hex.",
      "Click the selected tile again to deselect it.",
      "The HUD warns when a queen has one escape left and highlights the last move.",
      "A count badge on stacked hexes shows how many tiles are on that hex."
    ],
    advice: [
      "Place your Queen Bee early so your other tiles are free to move.",
      "Keep your Queen Bee near friendly tiles or with an escape route until you are ready to attack.",
      "Use Beetles to climb onto crowded hexes and block your opponent's movement.",
      "Grasshoppers are great for escaping, while Ants are best for slipping around the hive.",
      "Keep the hive connected; any move that would split it is illegal."
    ]
  },
  ludo: {
    name: "Ludo",
    family: "Strategy",
    mode: "local-four",
    aliases: ["ludo", "pachisi", "parcheesi", "sorry", "mensch argere dich nicht"],
    summary: "Roll a die, bring your four tokens out of base, race around the board, and be first to get all four tokens home against three AI rivals.",
    rules: [
      "Local four-seat game: you control South and three AI opponents control West, North, and East; seats take turns clockwise.",
      "Roll one die; a 6 brings a token out of base to your start cell, and any token on the track moves forward by the die.",
      "Landing on a square occupied by opponent tokens sends them back to base unless the square is a safe square.",
      "You need the exact roll to enter home; tokens cannot overshoot the home square.",
      "Safe squares and home columns are marked, and multiple tokens can share safe squares.",
      "Rolling a 6, capturing an opponent, or sending a token home earns an extra roll; three 6s in a row forfeit the turn.",
      "First seat with all four tokens home wins; if the 6000-move safety limit is reached, the most advanced seat wins."
    ],
    controls: [
      "Click Roll to roll the die, then click a highlighted token to move it.",
      "If your roll has no legal move, the turn passes automatically to the next seat.",
      "The player cards show each seat's home count, the active turn, and the AI opponent names.",
      "The die and status line show the last roll and whether you need to roll or pick a token."
    ],
    advice: [
      "Try to get tokens out of base with 6s so you have more choices on later rolls.",
      "Use safe squares and shared spaces to protect your tokens from captures.",
      "Look for chances to land on an opponent's token and send it back to base.",
      "Keep your tokens spread out so one bad roll does not leave you with no moves.",
      "Entering the home column needs an exact roll, so avoid leaving tokens where they might overshoot."
    ]
  }
};
