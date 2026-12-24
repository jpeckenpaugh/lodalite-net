export default {
  "blokus": {
    name: "Blokus",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["blokus", "blokus duo", "polyomino placement", "blockus"],
    summary: "Place 21 polyomino pieces on a 20x20 board. Cover your corner first, grow edge to edge without edge-touching your rival, and score more squares.",
    rules: [
      "Seat 0 (South) starts at the bottom-left corner (19,0) of the 20x20 board; seat 1 (Guest) starts at top-right (0,19).",
      "Each seat has the 21 standard polyominoes: 1 monomino, 1 domino, 2 trominoes, 5 tetrominoes and 12 pentominoes (89 squares).",
      "Your first piece must cover your starting corner; every later piece must share an edge with one of your own pieces.",
      "No piece may overlap another or share an edge with an opponent piece; diagonal corner contact with a rival is allowed.",
      "Pieces may be rotated and reflected freely; pass only when you have no legal placement, and two consecutive passes end the game.",
      "Each seat scores one point per square placed, with no end bonus; the higher score wins and a tie is a draw."
    ],
    controls: [
      "Tap an unused piece in the tray to select it; tap the selected piece again to deselect.",
      "Use Rotate and Flip to change the selected piece's orientation; marked cells show legal anchors for that orientation.",
      "Tap a marked cell to preview the piece as a ghost, then tap the active cell again or press Place to confirm.",
      "Press Cancel to clear the selection and ghost preview.",
      "When no placement is legal a Pass button appears; pressing it hands the turn over.",
      "The HUD shows each seat's points, pieces left, whose turn it is, and the final score when the game ends."
    ],
    advice: [
      "Open with a large pentomino hugging an edge or corner so you keep room to spread inward.",
      "Diagonal corner contacts create new anchor points; clumping pieces edge-to-edge can trap your own expansion.",
      "Place pieces against the board edges early, because interior gaps are harder to fill later.",
      "Watch your rival's frontier and claim space near their pieces diagonally to cut off their growth.",
      "Save compact or awkward pieces for tight gaps rather than spending them while the board is open."
    ]
  }
};
