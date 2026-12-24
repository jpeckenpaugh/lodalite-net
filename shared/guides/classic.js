export default {
  "tic-tac-toe": {
    name: "Tic-Tac-Toe",
    family: "Classic",
    mode: "two-seat",
    aliases: ["tic tac toe", "noughts and crosses", "tic-tac-toe", "tictactoe", "xs and os", "x and o"],
    summary: "Take turns marking a 3x3 grid. Get three of your mark in a row, column or diagonal before your opponent does.",
    rules: [
      "X moves first and O goes second; you play X or O depending on your seat.",
      "Each turn you claim one empty square on the 3x3 board.",
      "Three matching marks in a horizontal, vertical or diagonal line wins immediately.",
      "If all nine squares fill with no line, the game ends in a draw.",
      "The winning three squares are highlighted when the round ends."
    ],
    controls: [
      "Tap any empty square to place your mark; occupied squares are disabled.",
      "Open squares highlight as playable on your turn, and your tap sends the move immediately.",
      "The winning three marks are highlighted after a win.",
      "Each square is labeled by row and column, and your mark is shown as X or O."
    ],
    advice: [
      "Take a corner or the center first; those squares give you the most winning lines.",
      "Block an opponent who already has two in a row before chasing your own line.",
      "Look for a fork: two open lines that each need one more mark, so your rival can block only one.",
      "If you start in a corner and your opponent takes the center, grab the opposite corner to stay safe."
    ]
  },
  checkers: {
    name: "Checkers",
    family: "Classic",
    mode: "two-seat",
    aliases: ["draughts", "american checkers", "english draughts", "checker", "8x8 checkers"],
    summary: "Jump and capture on an 8x8 board. Crown your pieces into kings and leave your opponent with no legal move.",
    rules: [
      "Each side starts with 12 pieces on dark squares. Gold sits at the bottom and moves up; Teal sits at the top and moves down.",
      "Pieces move one dark square diagonally forward. Kings can also move diagonally backward.",
      "Captures are mandatory: if any capture is available, you must take one; chain jumps continue with the same piece and same turn.",
      "A piece reaching the far row is crowned a king immediately, even mid-jump, and a new king can keep jumping backward.",
      "You win when your opponent has no legal move at the start of their turn.",
      "There is no draw rule in this implementation; play ends only when a player has no legal move."
    ],
    controls: [
      "Tap one of your highlighted pieces to select it; legal destinations light up.",
      "Tap a highlighted destination to move or jump; a single jump is one tap and chains continue one hop at a time.",
      "When a chain jump is in progress, the piece on the landing square is already selected and must capture again.",
      "Tap the selected piece again to deselect it when the game is not forcing a chain.",
      "Kings show a crown badge, and captured pieces are highlighted before you jump."
    ],
    advice: [
      "Keep your back row intact as long as you can so your opponent cannot crown a piece cheaply.",
      "Favor moves that keep your pieces paired on diagonals so the enemy cannot trade a single piece for two.",
      "Look ahead through mandatory captures; a sacrifice is bad if it forces you into a losing exchange.",
      "Advance toward the center and keep your pieces off the edges, where they have fewer moves and are easier to trap.",
      "Once you have a king, use its backward moves to control both sides of the board."
    ]
  },
  chess: {
    name: "Chess",
    family: "Classic",
    mode: "two-seat",
    aliases: ["western chess", "international chess", "standard chess", "classical chess", "8x8 chess"],
    summary: "Play full 8x8 chess with castling, en passant and promotion. Checkmate your opponent or reach a draw by rule.",
    rules: [
      "White moves first from the bottom; Black answers from the top. Each piece moves by standard chess rules.",
      "Pawns can advance two squares from their start row, capture diagonally, and promote on the far row.",
      "Castling is allowed when the king and rook have not moved, the path is clear and the king does not start, pass through or land in check.",
      "En passant is available immediately after a pawn's two-square advance, and only on the next move.",
      "Checkmate wins. Stalemate, insufficient material, threefold repetition, and 100 half-moves without a pawn move or capture are automatic draws.",
      "There is no resign, draw offer or takeback button; games end by checkmate or an automatic draw rule."
    ],
    controls: [
      "Tap your piece to select it; legal destinations highlight, including captures and castling targets.",
      "Tap a highlighted square to move. Tap the same piece again or an empty square to clear the selection.",
      "When a pawn reaches the far row, pick Queen, Rook, Bishop or Knight from the promotion panel or choose Cancel.",
      "The board marks the last move, highlights your king when in check and labels each square with standard coordinates."
    ],
    advice: [
      "Develop knights and bishops toward the center and castle early to keep your king safe.",
      "Count attackers and defenders before every capture so you do not lose a piece for a cheaper one.",
      "In the opening, avoid moving the same piece twice or pushing your flank pawns without a clear reason.",
      "When you see a check, look for all three replies: move the king, block the check or capture the checking piece.",
      "Simplify into a winning endgame, but remember your bare king with only a bishop or knight cannot force mate."
    ]
  },
  "gem-miner": {
    name: "Gem Miner",
    family: "Classic",
    mode: "two-seat",
    alsoSolo: true,
    aliases: ["minesweeper", "mine sweeper", "minefield", "gem miner solo", "gem miner duel"],
    summary: "Clear a hidden 8x8 minefield of 10 mines and 54 safe gems. Play solo for a clean sweep or duel head-to-head.",
    rules: [
      "The board is 8x8 with 10 hidden mines and 54 safe tiles. Your first reveal is always safe; mines are placed after it, away from that tile.",
      "A revealed number tells you how many mines touch that tile, counting all eight neighbors.",
      "Revealing a zero clears the connected empty region and its numbered border; flagged tiles are skipped by that spread.",
      "In a duel, players alternate reveals. Hit a mine and you lose immediately; clear the last safe tile and you win.",
      "In solo, hitting a mine ends the run and clearing all 54 safe tiles wins. There is no turn limit or timer.",
      "Flagging toggles a marker only: it does not place mines, reveal a tile, pass the turn or end the game."
    ],
    controls: [
      "Tap a covered tile in reveal mode to uncover it; revealed tiles and numbered cells are no longer tappable.",
      "Use the Flag button in the action bar to switch between reveal mode and flag mode.",
      "In flag mode, tap a covered tile to place or remove a flag. Right-click any covered tile to toggle a flag from either mode.",
      "Flagged tiles cannot be revealed until you remove the flag.",
      "In solo, use Restart in the action bar for a fresh minefield; it turns flag mode off."
    ],
    advice: [
      "Start with a corner or edge tile; a zero there tends to open a larger safe area for you.",
      "Flag only mines you are confident about; a wrong flag blocks useful information and cannot be revealed.",
      "Read your numbers together: if a 1 touches one covered neighbor, that tile is a mine; if all its neighbors are flagged, your other neighbors are safe.",
      "In duel mode, remember that clearing the last safe tile wins, so avoid risky guesses when you have a safe deduction.",
      "If you must guess, choose a tile that gives the most new number information rather than an isolated hidden square."
    ]
  },
  xiangqi: {
    name: "Xiangqi",
    family: "Classic",
    mode: "two-seat",
    aliases: ["chinese chess", "xiang qi", "elephant chess", "chinese chess xiangqi"],
    summary: "Play Chinese chess on a 9x10 board with palaces, a river, cannons, horses and flying generals.",
    rules: [
      "Red moves first from the bottom and Black from the top. The river runs between the two halves of the board.",
      "Generals and advisors stay inside their 3x3 palace; generals move one step orthogonally, and an open file lets a general capture the opposing general.",
      "Elephants move two points diagonally, cannot cross the river and can be blocked at the eye. Advisors move one step diagonally inside the palace.",
      "Horses move in an L shape but can be blocked on the adjacent orthogonal leg. Chariots slide orthogonally; cannons move like chariots but capture by jumping exactly one screen.",
      "Soldiers move one point forward; after crossing the river they can also move sideways, never backward.",
      "Capturing the opposing general wins immediately. Checkmate wins, and a stalemate with no legal move loses for the player who cannot move. There is no draw or repetition rule."
    ],
    controls: [
      "Tap one of your pieces to select it; legal destinations highlight, including capture squares and check warnings.",
      "Tap a highlighted destination to move. Tap the selected piece again or another non-destination to clear the selection.",
      "The board uses Chinese glyphs for each side and marks the last move, selected piece and checked general.",
      "A Check alert appears beside the board when a general is attacked.",
      "There is no draw offer, undo or manual pass; play continues until a general is captured or a side has no legal move."
    ],
    advice: [
      "Protect your palace early; keep advisors and elephants near your general to blunt chariot and cannon attacks.",
      "Cannons need a screen to capture, so avoid leaving your lone piece on the same file or rank as an enemy cannon.",
      "Watch the horse legs: blocking the orthogonal square next to a horse can freeze it and save you a tempo.",
      "Advance soldiers across the river to open sideways moves, but do not strip your general's defenders too soon.",
      "Before moving, check whether your general is facing the enemy general on an open file; that geometry can become an immediate loss."
    ]
  },
  siziqi: {
    name: "Siziqi",
    family: "Classic",
    mode: "two-seat",
    aliases: ["connect four", "connect 4", "four in a row", "4 in a row", "gravity four", "siziqi"],
    summary: "Drop red or yellow discs into a 7-column, 6-row grid. Line up four in a row while your discs stack from the bottom.",
    rules: [
      "Red moves first and Yellow second. On each turn, pick a column that is not full and your disc drops to the lowest open slot.",
      "Four or more of your discs in a horizontal, vertical or diagonal line wins immediately.",
      "The board shows 6 rows and 7 columns; if every slot fills with no four in a row, the game is a draw.",
      "The last drop is marked and the winning four discs are highlighted when the game ends."
    ],
    controls: [
      "Tap any cell in a non-full column to drop your disc into that column; the disc settles at the lowest empty row.",
      "Full columns are disabled; any cell in an open column drops a disc into that column.",
      "The last disc dropped is marked, and the four discs that complete a win are highlighted.",
      "Column numbers in the labels run 1 to 7 so screen readers can announce each slot."
    ],
    advice: [
      "Control the center column; it gives you more four-in-a-row lines than any other column.",
      "Block an opponent with three in a row that has an open drop square, even if you have your own threat building.",
      "Stack two threats in different columns so your rival can block only one on their next turn.",
      "Look for diagonal traps by counting open slots beneath the squares you want to use.",
      "Avoid dropping directly above an opponent's disc in a column; it hands them a higher row above your disc."
    ]
  },
  reversi: {
    name: "Reversi",
    family: "Classic",
    mode: "two-seat",
    aliases: ["othello", "takeover", "flip discs", "reversi othello"],
    summary: "Place discs on an 8x8 board and flip your opponent's discs in every direction. Own the most discs when no moves remain.",
    rules: [
      "The game starts with two discs each in the center; Black moves first and White second.",
      "A move places your disc on an empty square so at least one straight line of opponent discs is bracketed by your discs. Every bracketed disc flips to your color.",
      "You must flip at least one disc. If you have no legal move, your turn is passed automatically and the opponent continues.",
      "When neither player can move, the game ends and the player with more discs wins. Equal counts are a draw.",
      "Scores update after each move, and the last move is marked on the board."
    ],
    controls: [
      "Tap a highlighted legal square to place your disc; illegal squares and occupied cells cannot be selected.",
      "Legal moves show a hint marker on your turn, and both disc scores update beside the board.",
      "The last move is marked so you can see where the latest flip started.",
      "There is no manual pass button and no undo; passing happens automatically when you have no legal move."
    ],
    advice: [
      "Corners can never be flipped, so claim them when you can and avoid squares next to an empty corner early.",
      "Edges are strong once secured, but opening an edge too soon often gives your opponent a corner.",
      "Flip fewer discs early if it keeps your opponent's options limited; disc count matters most at the end.",
      "Count your safe moves before choosing; if you must give your opponent a corner, make them pay elsewhere.",
      "In the endgame, watch parity: leaving your opponent the last move can decide the final score."
    ]
  },
  "nine-mens-morris": {
    name: "Nine Men's Morris",
    family: "Classic",
    mode: "two-seat",
    aliases: ["nine mens morris", "nine men's morris", "nine men morris", "morris", "mills", "mill game"],
    summary: "Place nine stones each, form mills to remove enemy stones, then slide toward a three-stone win.",
    rules: [
      "Each player starts with nine stones in hand. Players alternate placing one stone on any empty point until both hands are empty.",
      "Three of your stones on a straight mill line let you remove one opponent stone immediately; you must remove a loose stone outside a mill if one exists, otherwise any opponent stone.",
      "After all stones are placed, move one stone along a line to an adjacent empty point each turn.",
      "With exactly three stones on the board and an empty hand, you may fly a stone to any empty point instead of sliding.",
      "You lose if you have fewer than three stones in total, or if you have no legal move during the moving phase.",
      "A game is drawn after 100 actions, counting each place, move and removal."
    ],
    controls: [
      "During placing, tap a highlighted empty point to place a stone.",
      "During moving, tap one of your stones to select it, then tap a highlighted destination; tap the selected stone again to deselect.",
      "During removal, tap a highlighted opponent stone to remove it.",
      "The HUD shows each side's stones on the board and in hand, plus the current phase and turn.",
      "Mill lines and points are drawn on the board; valid actions highlight only when it is your turn."
    ],
    advice: [
      "Build pairs that can open into mills on either point so your opponent cannot block both.",
      "Try to form two mills at once or close one mill while opening another; double threats win you stones quickly.",
      "Keep your stones connected during the moving phase so you always have a legal slide.",
      "Use flying to your advantage when you reach three stones: keep them spread so you can strike open points.",
      "Do not place all your stones on the edges; the center points sit on more mill lines and give more mobility."
    ]
  },
  "dots-and-boxes": {
    name: "Dots and Boxes",
    family: "Classic",
    mode: "two-seat",
    aliases: ["dots and boxes", "dot and box", "boxes", "square game", "dots n boxes", "dots and boxes game"],
    summary: "Draw edges between dots on a 4x4 box grid. Close a box to claim it and take another turn immediately.",
    rules: [
      "The board has 4x4 boxes made from a 5x5 grid of dots, with 40 edges to draw.",
      "Players alternate drawing one undrawn edge between two neighboring dots.",
      "If your edge completes one or two boxes, you claim them for your score and take another turn.",
      "If your edge completes no box, the turn passes to your opponent.",
      "The game ends when all 40 edges are drawn; the player with more boxes wins and equal scores are a draw."
    ],
    controls: [
      "Tap an available edge to draw it; drawn edges are disabled and the last edge is marked.",
      "Edges highlight only when they are legal for you, and both box scores update beside the board.",
      "Claimed boxes fill with your color and initial, and the footer shows how many boxes are claimed.",
      "Dots are decorative and boxes cannot be tapped; all moves are made on the edges."
    ],
    advice: [
      "Avoid being the first to draw the third side of a box unless you have a plan; that hands your opponent the fourth side.",
      "When you must give away boxes, give the smallest chain or the one that leaves you a safe reply.",
      "Count the remaining edges late in the game; with only two boxes left, your next move can decide the whole chain.",
      "Take all the boxes in a chain once it opens; the extra turns let you control when the chain ends."
    ]
  },
  gomoku: {
    name: "Gomoku",
    family: "Classic",
    mode: "two-seat",
    aliases: ["five in a row", "five-in-a-row", "connect five", "go-moku", "gobang", "freestyle gomoku"],
    summary: "Place black and white stones on a 15x15 board. Be the first to connect five or more stones in a row in any direction.",
    rules: [
      "Black moves first and White second, placing one stone on any empty cell of the 15x15 grid.",
      "A continuous line of five or more stones horizontally, vertically or diagonally wins immediately. Overlines count, so six or more also wins.",
      "There are no forbidden moves or opening restrictions; this is freestyle Gomoku.",
      "If the board fills completely with no five-in-a-row, the game is a draw.",
      "The winning line and last move are highlighted, and the final move count is shown when the game ends."
    ],
    controls: [
      "Tap any empty cell to place your stone; occupied cells are disabled.",
      "Legal empty cells highlight on your turn and show a hover hint of your stone.",
      "The last move is marked, and the winning run is highlighted when the game ends.",
      "The board has 15 rows and columns, with center and star points drawn for orientation."
    ],
    advice: [
      "Build threats with open ends; a three with both ends open is much harder for your opponent to block than a closed three.",
      "Check for your opponent's four-in-a-row threats every turn and block the open winning square.",
      "Prefer central moves early; the center gives you more lines than the edges.",
      "Create two separate winning threats at once so your opponent can only block one.",
      "Do not rely on overlines as a trap; in freestyle Gomoku, your six or more in a row still wins."
    ]
  }
};
