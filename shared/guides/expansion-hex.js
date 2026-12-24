export default {
  "hex": {
    name: "Hex",
    family: "Strategy",
    mode: "two-seat",
    aliases: ["hex", "hex board game", "connection game", "rhombus hex", "nash hex"],
    summary: "Place stones on an 11x11 rhombus of hexagons and link your two edges before your rival; Gold claims top to bottom and Teal left to right.",
    rules: [
      "Gold moves first and wins by connecting the top edge to the bottom edge through its own adjacent hexes; Teal connects left to right.",
      "Adjacent hexes share a side; diagonal corner-only cells do not connect, and the six neighbours follow the rhombus grid.",
      "On each turn place one stone on any empty cell; stones never move or get captured, and there are no draws.",
      "A connection is detected by shortest-path search through your own stones, and the winning chain is highlighted on the board.",
      "There is no board fill before a win because every full Hex board must connect one of the two sides."
    ],
    controls: [
      "Tap any empty hex on your turn to place your stone; legal cells brighten on hover or focus.",
      "The four glowing edge bars show the goal sides: gold bars top and bottom, teal bars left and right.",
      "Player cards show whose turn it is, each side's connection direction, and your seat tag.",
      "After a win, the status banner names the winner and the winning path glows across the board.",
      "During a finished game or while spectating, all cells are disabled and the status reads accordingly."
    ],
    advice: [
      "Build a connected chain toward the opposite edge instead of scattering stones across the rhombus.",
      "Watch for an opponent stone one step from joining their two sides and block that hex immediately.",
      "Bridges that share a side with two of your stones are sturdy, while corner-only links do not connect.",
      "The centre gives shorter routes to both edges, but do not ignore a direct threat near either border.",
      "Aim to create two separate connection threats so your rival can block only one of them."
    ]
  }
};
