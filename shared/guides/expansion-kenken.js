export default {
  "kenken": {
    name: "KenKen",
    family: "Solo",
    mode: "solo",
    aliases: ["kenken", "calcudoku", "math sudoku", "kenken puzzle"],
    summary: "Fill a 4x4 or 6x6 Latin square so every arithmetic cage hits its target, with one unique solution per seeded puzzle.",
    rules: [
      "Easy gives a 4x4 grid, Regular a 6x6 grid, and Pro a harder 6x6 cage mix; every row and column uses each number 1 to grid size once.",
      "Cages are connected groups of cells labelled with a target and an operator; a single-value cage shows just its required number.",
      "Addition and multiplication cages use every value in the cell; subtraction and division cages always have two cells and compare them either way.",
      "You may place any value that fits its row and column; cages are checked when completed and turn red when their arithmetic is wrong.",
      "The puzzle is solved only when the whole grid matches the unique cage solution; clearing a cell is always allowed.",
      "Seeded generation reshuffles the Latin square, cage layout and operators, and verifies uniqueness before the puzzle starts."
    ],
    controls: [
      "Tap any cell to select it; its row, column and cage peers highlight, and tap the cell again to deselect.",
      "Tap a number from 1 to the grid size on the number pad to place it in the selected empty cell; unavailable numbers are dimmed.",
      "Tap Erase to clear the selected filled cell and try a different number.",
      "Watch cage labels in cell corners: completed correct cages turn teal and incorrect completed cages turn red.",
      "Check a cage label in its top-left cell for the target and operator, such as 12×, 3− or 2÷; single cells show only the required number."
    ],
    advice: [
      "Start with subtraction and division cages: two cells with target 1 must be consecutive, while a division target such as 3 sharply limits pairs.",
      "Use large multiplication cages and small addition targets to rule out high or low candidates before filling easy single-value cages.",
      "Scan rows and columns for numbers already used; a cell's legal candidates shrink quickly even before its cage is complete.",
      "When a completed cage turns red, erase one of its cells and test the alternative arrangement instead of guessing elsewhere."
    ]
  }
};
