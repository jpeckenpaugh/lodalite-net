import { render as render_reversi } from './renderers/reversi.js';
import { render as render_nineMensMorris } from './renderers/nine-mens-morris.js';
import { render as render_backgammon } from './renderers/backgammon.js';
import { render as render_dotsAndBoxes } from './renderers/dots-and-boxes.js';
import { render as render_wordHunt } from './renderers/word-hunt.js';
import { render as render_ginRummy } from './renderers/gin-rummy.js';
import { render as render_battleship } from './renderers/battleship.js';
import { render as render_crazyEights } from './renderers/crazy-eights.js';
import { render as render_liarsDice } from './renderers/liars-dice.js';
import { render as render_hearts } from './renderers/hearts.js';
import { render as render_Gomoku } from './renderers/gomoku.js';
import { render as render_Mancala } from './renderers/mancala.js';
import { render as render_Mastermind } from './renderers/mastermind.js';
import { render as render_Quarto } from './renderers/quarto.js';
import { render as render_Yacht } from './renderers/yacht.js';
import { render as render_Spades } from './renderers/spades.js';
import { render as render_Cribbage } from './renderers/cribbage.js';
import { render as render_Dominoes } from './renderers/dominoes.js';
import { render as render_ChineseCheckers } from './renderers/chinese-checkers.js';
import { render as render_MahjongSolitaire } from './renderers/mahjong-solitaire.js';
import { render as render_Pentago } from './renderers/pentago.js';
import { render as render_Sudoku } from './renderers/sudoku.js';
import { render as render_PegSolitaire } from './renderers/peg-solitaire.js';
import { render as render_Set } from './renderers/set.js';
import { render as render_Quoridor } from './renderers/quoridor.js';
import { render as render_Go } from './renderers/go.js';
import { render as render_Ludo } from './renderers/ludo.js';
import { render as render_WordDuel } from './renderers/word-duel.js';
import { render as render_Coup } from './renderers/coup.js';
import { render as render_Hive } from './renderers/hive.js';
import { render as render_hex } from './renderers/hex.js';
import { render as render_onitama } from './renderers/onitama.js';
import { render as render_abalone } from './renderers/abalone.js';
import { render as render_blokus } from './renderers/blokus.js';
import { render as render_tsuro } from './renderers/tsuro.js';
import { render as render_LoveLetter } from './renderers/love-letter.js';
import { render as render_skull } from './renderers/skull.js';
import { render as render_farkle } from './renderers/farkle.js';
import { render as render_freecell } from './renderers/freecell.js';
import { render as render_Game2048 } from './renderers/2048.js';
import { render as render_kenken } from './renderers/kenken.js';
import { render as render_SpellingBee } from './renderers/spelling-bee.js';
// Board renderers for the table page. DOM-only: no network, no game-state ownership.
//
// Orientations:
// - Tic-Tac-Toe: 3x3 grid, flat board index 0..8 row-major. Seat 0 = X, seat 1 = O.
// - Checkers: 8x8 fixed grid, row 0 at the top and row 7 at the bottom.
//   Seat 0 (Gold) starts at the bottom (rows 5-7) and seat 1 (Teal) at the top
//   (rows 0-2). Dark playable squares have (row + col) % 2 === 1.
// - Chess: 8x8 board[row][col], row 0 at the top. Seat 0 = White at the bottom,
//   seat 1 = Black at the top. Light squares have (row + col) % 2 === 0.
// - Gem Miner: size x size flat board (default 8x8), cell = { mine, revealed,
//   flagged, adjacent }. Hidden cells are covered buttons; flag mode and
//   right-click toggle flags.

const TIC_TAC_TOE = 'tic-tac-toe';
const CHECKERS = 'checkers';
const CHESS = 'chess';
const GEM_MINER = 'gem-miner';
const XIANGQI = 'xiangqi';
const SIZIQI = 'siziqi';
const SOLITAIRE = 'solitaire';

const CHESS_GLYPHS = {
  0: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  1: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

const CHESS_PIECE_NAMES = {
  k: 'King',
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn'
};

const CHESS_SVG_NS = 'http://www.w3.org/2000/svg';

function chessSvgNode(tag, attrs = {}) {
  const node =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(CHESS_SVG_NS, tag)
      : document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined) continue;
    node.setAttribute(name, String(value));
  }
  return node;
}

function chessShape(tag, attrs) {
  return { tag, attrs };
}

const CHESS_BASE_SHAPE = () =>
  chessShape('path', {
    d: 'M17 55.8Q16 59.4 20 59.4H44Q48 59.4 47 55.8L43.8 50.6H20.2Z'
  });

function chessPieceBodyShapes(type) {
  const shapes = [CHESS_BASE_SHAPE()];
  if (type === 'p') {
    shapes.push(
      chessShape('circle', { cx: 32, cy: 26.5, r: 8 }),
      chessShape('ellipse', { cx: 32, cy: 35.8, rx: 9.4, ry: 2.7 }),
      chessShape('path', {
        d: 'M25.4 38.4C25.6 44 24 47.4 22.2 50.9H41.8C40 47.4 38.4 44 38.6 38.4Z'
      })
    );
  } else if (type === 'r') {
    shapes.push(
      chessShape('path', {
        d: 'M21.5 14H26.6V18H29.1V14H34.9V18H37.4V14H42.5V25H21.5Z'
      }),
      chessShape('path', {
        d: 'M23.2 24.6H40.8L41.9 29.2H22.1Z'
      }),
      chessShape('path', {
        d: 'M24.4 28.8C25 36.2 23.8 44 21.4 51H42.6C40.2 44 39 36.2 39.6 28.8Z'
      })
    );
  } else if (type === 'n') {
    shapes.push(
      chessShape('path', {
        d: 'M22 51C22 45 24 40 28 36C24 36 20 34 18 30L14 29C14 26 15.2 24 18 23L17 20C19 15 24 12 30 11L31 6.5L35 11C41 12 45 17 45 24C45 30 43 35 40 39C38 42 37 46 37 51Z'
      }),
      chessShape('path', {
        d: 'M31 12C36 15 38.5 21 37.5 28C36.6 33 33.6 37 31 41',
        fill: 'none'
      })
    );
  } else if (type === 'b') {
    shapes.push(
      chessShape('circle', { cx: 32, cy: 8.6, r: 2.6 }),
      chessShape('path', {
        d: 'M32 11C38 12 42 19 42 27C42 33 38 37 32 38C26 37 22 33 22 27C22 19 26 12 32 11Z'
      }),
      chessShape('path', {
        d: 'M24 37.3H40L41.6 42.2H22.4Z'
      }),
      chessShape('path', {
        d: 'M24.6 42C24.2 45.2 22.6 48.2 21 51H43C41.4 48.2 39.8 45.2 39.4 42Z'
      })
    );
  } else if (type === 'q') {
    shapes.push(
      chessShape('circle', { cx: 32, cy: 8.2, r: 2.5 }),
      chessShape('path', {
        d: 'M20.5 33L15.5 17L24.5 24L32 10.5L39.5 24L48.5 17L43.5 33Z'
      }),
      chessShape('circle', { cx: 15.4, cy: 15.4, r: 2.2 }),
      chessShape('circle', { cx: 48.6, cy: 15.4, r: 2.2 }),
      chessShape('path', {
        d: 'M20 32.8H44L42.6 37.8H21.4Z'
      }),
      chessShape('path', {
        d: 'M23.5 37.8C24 43 22.5 48 20.5 51H43.5C41.5 48 40 43 40.5 37.8Z'
      })
    );
  } else {
    // King
    shapes.push(
      chessShape('path', {
        d: 'M30.4 4.8H33.6V8.8H37.6V11.9H33.6V16H30.4V11.9H26.4V8.8H30.4Z'
      }),
      chessShape('path', {
        d: 'M22 31L19 19L26 25L32 17L38 25L45 19L42 31Z'
      }),
      chessShape('path', {
        d: 'M20.5 31H43.5L42 36H22Z'
      }),
      chessShape('path', {
        d: 'M23.5 36C24 42 22.5 47 20.5 51H43.5C41.5 47 40 42 40.5 36Z'
      })
    );
  }
  return shapes;
}

function buildChessPiece(seat, type, uid) {
  const piece = document.createElement('span');
  piece.className = `t-chess-piece seat-${seat}`;
  piece.dataset.piece = type;
  piece.dataset.seat = String(seat);
  piece.setAttribute('aria-hidden', 'true');

  const white = seat !== 1;
  const svg = chessSvgNode('svg', {
    viewBox: '0 0 64 64',
    'aria-hidden': 'true',
    focusable: 'false'
  });
  const defs = chessSvgNode('defs');
  const linear = chessSvgNode('linearGradient', {
    id: `chess-body-${uid}`,
    x1: '16%',
    y1: '4%',
    x2: '84%',
    y2: '100%'
  });
  const linearStops = white
    ? [
        ['0%', '#fffefa'],
        ['48%', '#f1e6cd'],
        ['100%', '#bfa978']
      ]
    : [
        ['0%', '#8d98b2'],
        ['42%', '#343d55'],
        ['100%', '#0e131f']
      ];
  for (const [offset, color] of linearStops) {
    linear.appendChild(chessSvgNode('stop', { offset, 'stop-color': color }));
  }
  const radial = chessSvgNode('radialGradient', {
    id: `chess-hi-${uid}`,
    cx: '32%',
    cy: '20%',
    r: '74%'
  });
  const radialStops = white
    ? [
        ['0%', 'rgba(255,255,255,0.95)'],
        ['42%', 'rgba(255,255,255,0.22)'],
        ['100%', 'rgba(255,255,255,0)']
      ]
    : [
        ['0%', 'rgba(232,242,255,0.72)'],
        ['40%', 'rgba(196,216,255,0.16)'],
        ['100%', 'rgba(196,216,255,0)']
      ];
  for (const [offset, color] of radialStops) {
    radial.appendChild(chessSvgNode('stop', { offset, 'stop-color': color }));
  }
  defs.appendChild(linear);
  defs.appendChild(radial);
  svg.appendChild(defs);

  const shapes = chessPieceBodyShapes(type);
  const outline = white ? '#4a3520' : '#050912';
  const strokeWidth = 1.5;

  const bodyGroup = chessSvgNode('g', {
    fill: `url(#chess-body-${uid})`,
    stroke: outline,
    'stroke-width': strokeWidth,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round'
  });
  const highlightGroup = chessSvgNode('g', {
    fill: `url(#chess-hi-${uid})`,
    stroke: 'none'
  });
  for (const shape of shapes) {
    bodyGroup.appendChild(chessSvgNode(shape.tag, shape.attrs));
    // Skip duplicating stroke-only detail paths in the highlight pass.
    if (shape.attrs.fill !== 'none') {
      highlightGroup.appendChild(chessSvgNode(shape.tag, shape.attrs));
    }
  }
  svg.appendChild(bodyGroup);
  svg.appendChild(highlightGroup);

  const details = [];
  if (type === 'r') {
    details.push(
      chessShape('path', {
        d: 'M29.8 47V41.5C29.8 38.8 34.2 38.8 34.2 41.5V47Z'
      })
    );
  } else if (type === 'n') {
    details.push(
      chessShape('circle', { cx: 25.4, cy: 22.5, r: 1.35 }),
      chessShape('circle', { cx: 18.2, cy: 26.8, r: 0.9 })
    );
  } else if (type === 'b') {
    details.push(
      chessShape('path', {
        d: 'M32.6 17L37.6 26.4'
      })
    );
  } else if (type === 'q') {
    details.push(
      chessShape('circle', { cx: 24.5, cy: 24, r: 1.4 }),
      chessShape('circle', { cx: 39.5, cy: 24, r: 1.4 }),
      chessShape('circle', { cx: 32, cy: 35.2, r: 1.9 })
    );
  } else if (type === 'k') {
    details.push(chessShape('circle', { cx: 32, cy: 33.5, r: 1.9 }));
  }
  if (details.length) {
    const detailGroup = chessSvgNode('g', {
      fill: white ? 'rgba(74,53,32,0.62)' : 'rgba(224,180,92,0.9)',
      stroke: white ? 'none' : 'rgba(224,180,92,0.28)',
      'stroke-width': type === 'b' ? 1.7 : 0.7,
      'stroke-linecap': 'round'
    });
    for (const shape of details) {
      detailGroup.appendChild(chessSvgNode(shape.tag, shape.attrs));
    }
    svg.appendChild(detailGroup);
  }

  // A subtle gold collar line on the base adds depth without changing the
  // piece silhouette.
  svg.appendChild(
    chessSvgNode('path', {
      d: 'M21.8 53.2H42.2',
      fill: 'none',
      stroke: white ? 'rgba(190,140,62,0.65)' : 'rgba(246,196,83,0.55)',
      'stroke-width': 1.1,
      'stroke-linecap': 'round'
    })
  );

  piece.appendChild(svg);
  return piece;
}

function clear(node) {
  node.replaceChildren();
}

function sqKey(r, c) {
  return r * 8 + c;
}

function isSquare(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    value[0] >= 0 &&
    value[0] < 8 &&
    value[1] >= 0 &&
    value[1] < 8
  );
}

function sameSquare(a, b) {
  return isSquare(a) && isSquare(b) && a[0] === b[0] && a[1] === b[1];
}

function squareName(r, c) {
  return `${String.fromCharCode(97 + c)}${8 - r}`;
}

function cellAt(board, r, c) {
  if (!board) return null;
  if (Array.isArray(board[r])) return board[r][c] ?? null;
  const flat = board[r * 8 + c];
  return flat ?? null;
}

function renderTicTacToe(boardEl, options) {
  const { state, interactive = false, previewMark = '', onMove } = options;
  const board = Array.isArray(state?.board) ? state.board : [];
  const winning = new Set(Array.isArray(state?.winningLine) ? state.winningLine : []);
  const canPlay = interactive && state?.status === 'playing';

  boardEl.className = 't-board t-ttt';
  clear(boardEl);

  for (let index = 0; index < 9; index += 1) {
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;
    const mark = board[index];
    const occupied = mark !== null && mark !== undefined && mark !== '';
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 't-ttt-cell';
    cell.dataset.index = String(index);
    cell.dataset.row = String(row - 1);
    cell.dataset.col = String(col - 1);

    if (occupied) {
      cell.classList.add(mark === 'X' ? 'is-x' : 'is-o');
      cell.textContent = String(mark);
      cell.setAttribute('aria-label', `Row ${row}, column ${col}: ${mark}`);
    } else {
      cell.classList.add('is-empty');
      cell.setAttribute('aria-label', `Row ${row}, column ${col}: empty`);
    }

    if (winning.has(index)) cell.classList.add('is-win');

    const tappable = canPlay && !occupied;
    if (tappable) {
      cell.classList.add('is-playable');
      if (previewMark) cell.dataset.preview = previewMark;
      cell.addEventListener('click', () => {
        if (typeof onMove === 'function') onMove({ type: 'place', index });
      });
    } else {
      cell.disabled = true;
    }

    boardEl.appendChild(cell);
  }
}

function renderCheckers(boardEl, options) {
  const {
    state,
    interactive = false,
    selectedFrom = null,
    legalMoves = [],
    onSelect,
    onMove
  } = options;
  const board = state?.board;
  const canPlay = interactive && state?.status === 'playing';

  const movesByFrom = new Map();
  const usableMoves = canPlay && Array.isArray(legalMoves) ? legalMoves : [];
  for (const move of usableMoves) {
    if (!move || !isSquare(move.from) || !isSquare(move.to)) continue;
    const key = sqKey(move.from[0], move.from[1]);
    if (!movesByFrom.has(key)) movesByFrom.set(key, []);
    movesByFrom.get(key).push(move);
  }

  const destByKey = new Map();
  const capturedKeys = new Set();
  const selectedKey =
    canPlay && isSquare(selectedFrom) ? sqKey(selectedFrom[0], selectedFrom[1]) : null;
  if (selectedKey !== null) {
    for (const move of movesByFrom.get(selectedKey) || []) {
      destByKey.set(sqKey(move.to[0], move.to[1]), move);
      if (Math.abs(move.to[0] - move.from[0]) === 2 && Math.abs(move.to[1] - move.from[1]) === 2) {
        capturedKeys.add(
          sqKey((move.from[0] + move.to[0]) / 2, (move.from[1] + move.to[1]) / 2)
        );
      }
    }
  }

  boardEl.className = 't-board t-checkers';
  clear(boardEl);

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const dark = (r + c) % 2 === 1;
      const piece = cellAt(board, r, c);
      const key = sqKey(r, c);
      const hasPiece = !!piece && typeof piece === 'object';

      const sq = document.createElement(dark ? 'button' : 'div');
      sq.className = `t-chk-sq ${dark ? 'is-dark' : 'is-light'}`;
      sq.dataset.row = String(r);
      sq.dataset.col = String(c);

      if (!dark) {
        sq.setAttribute('aria-hidden', 'true');
      } else if (hasPiece) {
        sq.type = 'button';
      } else {
        sq.type = 'button';
      }

      if (hasPiece) {
        const seat = piece.seat === 1 ? 1 : 0;
        const king = !!piece.king;
        sq.classList.add('has-piece', `piece-seat-${seat}`);
        if (king) sq.classList.add('has-king');

        const pieceEl = document.createElement('span');
        pieceEl.className = `t-chk-piece seat-${seat}${king ? ' is-king' : ''}`;
        pieceEl.setAttribute('aria-hidden', 'true');
        if (king) {
          const crown = document.createElement('span');
          crown.className = 't-chk-crown';
          crown.textContent = '♛';
          pieceEl.appendChild(crown);
        }
        sq.appendChild(pieceEl);
      }

      if (dark) {
        const fromMoves = movesByFrom.get(key);
        const isSource = !!fromMoves && fromMoves.length > 0;
        const isSelected = selectedKey === key;
        const destMove = destByKey.get(key);
        const isDest = !!destMove;
        const isCaptureDest =
          isDest &&
          Math.abs(destMove.to[0] - destMove.from[0]) === 2 &&
          Math.abs(destMove.to[1] - destMove.from[1]) === 2;
        const isCaptured = hasPiece && capturedKeys.has(key);

        if (isSource) sq.classList.add('is-source');
        if (isSelected) sq.classList.add('is-selected');
        if (isDest) sq.classList.add('is-dest');
        if (isCaptureDest) sq.classList.add('is-capture-dest');
        if (isCaptured) sq.classList.add('is-captured');

        const seatWord = hasPiece ? (piece.seat === 1 ? 'Teal' : 'Gold') : '';
        let label;
        if (hasPiece) {
          label = `${seatWord} ${piece.king ? 'king' : 'piece'} on ${squareName(r, c)}`;
        } else {
          label = `Empty square ${squareName(r, c)}`;
        }
        if (isSelected) label += ', selected';
        if (isDest) label += isCaptureDest ? ', capture destination' : ', legal destination';
        else if (isSource) label += ', can move';
        sq.setAttribute('aria-label', label);

        if (!canPlay) {
          sq.disabled = true;
        } else {
          sq.addEventListener('click', () => {
            const currentDest = destByKey.get(key);
            if (currentDest) {
              if (typeof onMove === 'function') {
                onMove({ from: currentDest.from.slice(), to: currentDest.to.slice() });
              }
              return;
            }
            const sources = movesByFrom.get(key);
            if (sources && sources.length > 0) {
              if (selectedKey === key) {
                const forced =
                  isSquare(options.mustContinueFrom) &&
                  sameSquare(options.mustContinueFrom, [r, c]);
                if (!forced && typeof onSelect === 'function') onSelect(null);
              } else if (typeof onSelect === 'function') {
                onSelect([r, c]);
              }
              return;
            }
            // Tapping a square that is not a legal source or destination clears selection.
            if (selectedKey !== null && typeof onSelect === 'function') onSelect(null);
          });
        }
      }

      boardEl.appendChild(sq);
    }
  }
}

function renderChess(boardEl, options) {
  const {
    state,
    interactive = false,
    selectedFrom = null,
    legalMoves = [],
    onSelect,
    onMove
  } = options;
  const board = state?.board;
  const canPlay = interactive && state?.status === 'playing';
  const usableMoves = canPlay && Array.isArray(legalMoves) ? legalMoves : [];

  const sources = new Set();
  for (const move of usableMoves) {
    if (!move || !isSquare(move.from) || !isSquare(move.to)) continue;
    sources.add(sqKey(move.from[0], move.from[1]));
  }

  const selectedKey =
    canPlay && isSquare(selectedFrom) ? sqKey(selectedFrom[0], selectedFrom[1]) : null;
  const destByKey = new Map();
  if (selectedKey !== null) {
    for (const move of usableMoves) {
      if (!move || !isSquare(move.from) || !isSquare(move.to)) continue;
      if (sqKey(move.from[0], move.from[1]) !== selectedKey) continue;
      destByKey.set(sqKey(move.to[0], move.to[1]), move);
    }
  }

  const last = state?.lastMove;
  const lastFromKey = last && isSquare(last.from) ? sqKey(last.from[0], last.from[1]) : null;
  const lastToKey = last && isSquare(last.to) ? sqKey(last.to[0], last.to[1]) : null;
  let checkKey = null;
  if (state?.inCheck) {
    const turnSeat = state.turn === 1 ? 1 : 0;
    for (let r = 0; r < 8 && checkKey === null; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const piece = cellAt(board, r, c);
        if (piece && piece.type === 'k' && (piece.seat === 1 ? 1 : 0) === turnSeat) {
          checkKey = sqKey(r, c);
          break;
        }
      }
    }
  }

  boardEl.className = 't-board t-chess';
  clear(boardEl);

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const light = (r + c) % 2 === 0;
      const key = sqKey(r, c);
      const coord = squareName(r, c);
      const piece = cellAt(board, r, c);
      const validPiece = Boolean(
        piece &&
          typeof piece === 'object' &&
          CHESS_GLYPHS[piece.seat === 1 ? 1 : 0] &&
          CHESS_GLYPHS[piece.seat === 1 ? 1 : 0][piece.type]
      );
      const pieceSeat = validPiece && piece.seat === 1 ? 1 : 0;

      const sq = document.createElement('button');
      sq.type = 'button';
      sq.className = `t-chess-sq ${light ? 'is-light' : 'is-dark'}`;
      sq.dataset.row = String(r);
      sq.dataset.col = String(c);
      sq.dataset.square = coord;

      let label;
      if (validPiece) {
        const seatWord = pieceSeat === 1 ? 'Black' : 'White';
        const typeWord = CHESS_PIECE_NAMES[piece.type] || 'Piece';
        sq.classList.add('has-piece', `piece-seat-${pieceSeat}`);
        label = `${seatWord} ${typeWord} on ${coord}`;

        const pieceEl = buildChessPiece(pieceSeat, piece.type, `${r}-${c}`);
        sq.appendChild(pieceEl);
      } else {
        label = `Empty square ${coord}`;
      }

      const isSource = sources.has(key);
      const isSelected = selectedKey === key;
      const destMove = destByKey.get(key);
      const isDest = Boolean(destMove);
      const isCaptureDest = isDest && validPiece;
      if (isSource) sq.classList.add('is-source');
      if (isSelected) sq.classList.add('is-selected');
      if (isDest) sq.classList.add('is-dest');
      if (isCaptureDest) sq.classList.add('is-capture-dest');
      if (lastFromKey === key || lastToKey === key) sq.classList.add('is-last');
      if (checkKey === key) sq.classList.add('is-check');

      if (isSelected) label += ', selected';
      if (isDest) label += isCaptureDest ? ', capture destination' : ', legal destination';
      else if (isSource) label += ', can move';
      if (checkKey === key) label += ', in check';
      sq.setAttribute('aria-label', label);

      if (!canPlay) {
        sq.disabled = true;
      } else {
        sq.addEventListener('click', () => {
          const destination = destByKey.get(key);
          if (destination) {
            if (typeof onMove === 'function') {
              onMove({ from: destination.from.slice(), to: destination.to.slice() });
            }
            return;
          }
          if (key === selectedKey) {
            if (typeof onSelect === 'function') onSelect(null);
            return;
          }
          if (isSource) {
            if (typeof onSelect === 'function') onSelect([r, c]);
            return;
          }
          // Clicking an empty or opponent square that is not a destination clears selection.
          if (selectedKey !== null && typeof onSelect === 'function') onSelect(null);
        });
      }

      boardEl.appendChild(sq);
    }
  }
}

const XIANGQI_ROWS = 10;
const XIANGQI_COLS = 9;

const XIANGQI_GLYPHS = {
  0: { k: '帅', a: '仕', b: '相', n: '马', r: '车', c: '炮', p: '兵' },
  1: { k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒' }
};

const XIANGQI_NAMES = {
  k: 'General',
  a: 'Advisor',
  b: 'Elephant',
  n: 'Horse',
  r: 'Chariot',
  c: 'Cannon',
  p: 'Soldier'
};

function isXqSquare(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    value[0] >= 0 &&
    value[0] < XIANGQI_ROWS &&
    value[1] >= 0 &&
    value[1] < XIANGQI_COLS
  );
}

function xqKey(r, c) {
  return r * XIANGQI_COLS + c;
}

function xqSquareName(r, c) {
  return `${String.fromCharCode(97 + c)}${10 - r}`;
}

function renderXiangqi(boardEl, options) {
  const {
    state,
    interactive = false,
    selectedFrom = null,
    legalMoves = [],
    onSelect,
    onMove
  } = options;
  const board = state?.board;
  const canPlay = interactive && state?.status === 'playing';
  const usableMoves = canPlay && Array.isArray(legalMoves) ? legalMoves : [];

  const sources = new Set();
  for (const move of usableMoves) {
    if (!move || !isXqSquare(move.from) || !isXqSquare(move.to)) continue;
    sources.add(xqKey(move.from[0], move.from[1]));
  }

  const selectedKey =
    canPlay && isXqSquare(selectedFrom) ? xqKey(selectedFrom[0], selectedFrom[1]) : null;
  const destByKey = new Map();
  if (selectedKey !== null) {
    for (const move of usableMoves) {
      if (!move || !isXqSquare(move.from) || !isXqSquare(move.to)) continue;
      if (xqKey(move.from[0], move.from[1]) !== selectedKey) continue;
      destByKey.set(xqKey(move.to[0], move.to[1]), move);
    }
  }

  const last = state?.lastMove;
  const lastFromKey = last && isXqSquare(last.from) ? xqKey(last.from[0], last.from[1]) : null;
  const lastToKey = last && isXqSquare(last.to) ? xqKey(last.to[0], last.to[1]) : null;
  let checkKey = null;
  if (state?.inCheck) {
    const turnSeat = state.turn === 1 ? 1 : 0;
    for (let r = 0; r < XIANGQI_ROWS && checkKey === null; r += 1) {
      for (let c = 0; c < XIANGQI_COLS; c += 1) {
        const piece = board?.[r]?.[c];
        if (piece && piece.type === 'k' && (piece.seat === 1 ? 1 : 0) === turnSeat) {
          checkKey = xqKey(r, c);
          break;
        }
      }
    }
  }

  boardEl.className = 't-board t-xiangqi';
  clear(boardEl);

  for (let r = 0; r < XIANGQI_ROWS; r += 1) {
    for (let c = 0; c < XIANGQI_COLS; c += 1) {
      const key = xqKey(r, c);
      const coord = xqSquareName(r, c);
      const piece = board?.[r]?.[c] ?? null;
      const glyphs = piece ? XIANGQI_GLYPHS[piece.seat === 1 ? 1 : 0] : null;
      const validPiece = Boolean(piece && typeof piece === 'object' && glyphs && glyphs[piece.type]);
      const pieceSeat = validPiece && piece.seat === 1 ? 1 : 0;

      const sq = document.createElement('button');
      sq.type = 'button';
      sq.className = 't-xiangqi-sq';
      sq.dataset.row = String(r);
      sq.dataset.col = String(c);
      sq.dataset.square = coord;
      if (r === 4 || r === 5) sq.classList.add('river-edge');

      let label;
      if (validPiece) {
        const seatWord = pieceSeat === 1 ? 'Black' : 'Red';
        const typeWord = XIANGQI_NAMES[piece.type] || 'Piece';
        sq.classList.add('has-piece', `piece-seat-${pieceSeat}`);
        label = `${seatWord} ${typeWord} on ${coord}`;
        const pieceEl = document.createElement('span');
        pieceEl.className = `t-xiangqi-piece seat-${pieceSeat}`;
        pieceEl.setAttribute('aria-hidden', 'true');
        pieceEl.textContent = glyphs[piece.type];
        sq.appendChild(pieceEl);
      } else {
        label = `Empty square ${coord}`;
      }

      const isSource = sources.has(key);
      const isSelected = selectedKey === key;
      const destMove = destByKey.get(key);
      const isDest = Boolean(destMove);
      const isCaptureDest = isDest && validPiece;
      if (isSource) sq.classList.add('is-source');
      if (isSelected) sq.classList.add('is-selected');
      if (isDest) sq.classList.add('is-dest');
      if (isCaptureDest) sq.classList.add('is-capture-dest');
      if (lastFromKey === key || lastToKey === key) sq.classList.add('is-last');
      if (checkKey === key) sq.classList.add('is-check');

      if (isSelected) label += ', selected';
      if (isDest) label += isCaptureDest ? ', capture destination' : ', legal destination';
      else if (isSource) label += ', can move';
      if (checkKey === key) label += ', in check';
      sq.setAttribute('aria-label', label);

      if (!canPlay) {
        sq.disabled = true;
      } else {
        sq.addEventListener('click', () => {
          const destination = destByKey.get(key);
          if (destination) {
            if (typeof onMove === 'function') {
              onMove({ from: destination.from.slice(), to: destination.to.slice() });
            }
            return;
          }
          if (key === selectedKey) {
            if (typeof onSelect === 'function') onSelect(null);
            return;
          }
          if (isSource) {
            if (typeof onSelect === 'function') onSelect([r, c]);
            return;
          }
          if (selectedKey !== null && typeof onSelect === 'function') onSelect(null);
        });
      }

      boardEl.appendChild(sq);
    }
  }
}

function renderGemMiner(boardEl, options) {
  const {
    state,
    interactive = false,
    flagMode = false,
    onMove
  } = options;
  const board = Array.isArray(state?.board) ? state.board : [];
  const size =
    Number.isInteger(state?.size) && state.size > 0 && state.size <= 16 ? state.size : 8;
  const canPlay = interactive && state?.status === 'playing';
  const lost = state?.status === 'finished' && state?.result === 'mine';
  const lastMove = state?.lastMove;
  const lastIndex =
    lastMove && Number.isInteger(lastMove.index)
      ? lastMove.index
      : Number.isInteger(state?.mineIndex)
        ? state.mineIndex
        : -1;

  boardEl.className = 't-board t-gems';
  if (flagMode) boardEl.classList.add('is-flag-mode');
  boardEl.style.setProperty('--gm-size', String(size));
  clear(boardEl);

  const total = size * size;
  for (let index = 0; index < total; index += 1) {
    const cell = board[index] && typeof board[index] === 'object' ? board[index] : {};
    const r = Math.floor(index / size);
    const c = index % size;
    const coord = `${String.fromCharCode(97 + c)}${size - r}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 't-gem-cell';
    btn.dataset.index = String(index);
    btn.dataset.row = String(r);
    btn.dataset.col = String(c);

    let label;
    if (cell.revealed) {
      btn.classList.add('is-revealed');
      btn.disabled = true;
      if (cell.mine) {
        btn.classList.add('is-mine');
        btn.textContent = '💣';
        label = `Mine at ${coord}`;
      } else {
        const adjacent = Number.isInteger(cell.adjacent) ? cell.adjacent : 0;
        if (adjacent > 0) {
          btn.classList.add(`is-n${Math.min(adjacent, 8)}`);
          btn.textContent = String(adjacent);
          label = `Revealed ${coord}: ${adjacent} adjacent ${adjacent === 1 ? 'mine' : 'mines'}`;
        } else {
          btn.classList.add('is-empty');
          label = `Revealed ${coord}: clear`;
        }
      }
    } else if (lost && cell.mine) {
      btn.classList.add('is-mine-ghost');
      btn.textContent = '💣';
      btn.disabled = true;
      label = `Mine at ${coord}`;
    } else if (cell.flagged) {
      btn.classList.add('is-covered', 'is-flagged');
      btn.textContent = '🚩';
      label = `Flagged tile at ${coord}`;
    } else {
      btn.classList.add('is-covered');
      label = `Hidden tile at ${coord}`;
    }

    if (index === lastIndex) btn.classList.add('is-last');
    btn.setAttribute('aria-label', label);

    if (!canPlay || cell.revealed || (lost && cell.mine)) {
      btn.disabled = true;
    } else {
      btn.addEventListener('click', () => {
        if (typeof onMove !== 'function') return;
        if (flagMode) {
          onMove({ type: 'flag', index });
        } else if (!cell.flagged) {
          onMove({ type: 'reveal', index });
        }
      });
      btn.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (typeof onMove === 'function') onMove({ type: 'flag', index });
      });
    }

    boardEl.appendChild(btn);
  }
}

function renderSiziqi(boardEl, options) {
  const { state, interactive = false, onMove } = options;
  const board = state?.board;
  const canPlay = interactive && state?.status === 'playing';
  const winning = new Set(
    Array.isArray(state?.winningLine) ? state.winningLine.map(([r, c]) => `${r},${c}`) : []
  );
  const last = state?.lastMove;
  const lastKey = last && Number.isInteger(last.row) && Number.isInteger(last.column)
    ? `${last.row},${last.column}`
    : null;

  boardEl.className = 't-board t-siziqi';
  clear(boardEl);

  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const cell = board?.[r]?.[c] ?? null;
      const fullColumn = board?.[0]?.[c] != null;
      const key = `${r},${c}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 't-siziqi-cell';
      btn.dataset.row = String(r);
      btn.dataset.col = String(c);
      const seatNum = cell === 'R' ? 0 : cell === 'Y' ? 1 : null;
      if (seatNum !== null) {
        btn.classList.add('has-disc', `seat-${seatNum}`);
        const disc = document.createElement('span');
        disc.className = `t-siziqi-disc seat-${seatNum}`;
        disc.setAttribute('aria-hidden', 'true');
        // Only the newest disc drops from the top of its column; the distance
        // is expressed in row strides relative to the disc's own cell.
        if (lastKey === key && disc.style && typeof disc.style.setProperty === 'function') {
          disc.style.setProperty('--drop-rows', String(r));
        }
        btn.appendChild(disc);
      }
      if (winning.has(key)) btn.classList.add('is-win');
      if (lastKey === key) btn.classList.add('is-last');

      const seatWord = seatNum === null ? 'Empty' : seatNum === 0 ? 'Red' : 'Yellow';
      btn.setAttribute(
        'aria-label',
        `${seatWord} slot, column ${c + 1}, row ${r + 1}${canPlay && !fullColumn ? ', drop here' : ''}`
      );

      if (!canPlay || fullColumn) {
        btn.disabled = true;
      } else {
        btn.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove({ column: c });
        });
      }
      boardEl.appendChild(btn);
    }
  }
}

const SOL_SUITS = ['S', 'H', 'D', 'C'];
const SOL_SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
const SOL_RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function solCard(id) {
  const suitIndex = Math.floor(id / 13);
  const suit = SOL_SUITS[suitIndex] || 'S';
  const rank = (id % 13) + 1;
  return {
    id,
    suit,
    symbol: SOL_SUIT_SYMBOLS[suit],
    rank,
    label: SOL_RANK_LABELS[rank],
    color: suit === 'H' || suit === 'D' ? 'red' : 'black'
  };
}

function solSourceKey(from) {
  if (!from || typeof from !== 'object') return '';
  if (from.zone === 'waste') return 'waste';
  if (from.zone === 'tableau') return `tableau:${from.pile}:${from.index}`;
  return '';
}

function solDestKey(to) {
  if (!to || typeof to !== 'object') return '';
  if (to.zone === 'foundation') return `foundation:${to.pile}`;
  if (to.zone === 'tableau') return `tableau:${to.pile}`;
  return '';
}

function solCardHtml(id, extraClass = '', attrs = '') {
  const c = solCard(id);
  return `<button type="button" class="t-sol-card ${extraClass}" data-card-id="${c.id}" data-rank="${c.rank}" data-suit="${c.suit}" ${attrs}>
    <span class="sol-corner sol-corner-top"><span>${c.label}</span><span>${c.symbol}</span></span>
    <span class="sol-big" aria-hidden="true">${c.symbol}</span>
    <span class="sol-corner sol-corner-bottom"><span>${c.label}</span><span>${c.symbol}</span></span>
  </button>`;
}

function renderSolitaire(boardEl, options) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    solitaireSelected = null,
    onSelectSolitaire,
    onMove
  } = options;
  const canPlay = interactive && state?.status === 'playing';
  const usable = canPlay && Array.isArray(legalMoves) ? legalMoves : [];
  const sources = new Set();
  const destBySource = new Map();
  let drawMove = null;
  let recycleMove = null;
  for (const move of usable) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'draw') drawMove = move;
    else if (move.type === 'recycle') recycleMove = move;
    else if (move.type === 'move') {
      const sk = solSourceKey(move.from);
      const dk = solDestKey(move.to);
      if (!sk || !dk) continue;
      sources.add(sk);
      if (!destBySource.has(sk)) destBySource.set(sk, new Map());
      destBySource.get(sk).set(dk, move);
    }
  }
  let selected = solitaireSelected;
  if (selected && !sources.has(selected)) selected = null;
  const selectedDests = selected && destBySource.has(selected) ? destBySource.get(selected) : null;

  const board = state?.board || {};
  boardEl.className = 't-board t-solitaire';
  clear(boardEl);

  boardEl.innerHTML = '';

  const root = document.createElement('div');
  root.className = 't-sol-layout';

  const top = document.createElement('div');
  top.className = 't-sol-top';

  // Column 0: stock
  const stockWrap = document.createElement('div');
  stockWrap.className = 't-sol-pile t-sol-stock';
  const stockCount = Array.isArray(state?.stock) ? state.stock.length : 0;
  const stockBtn = document.createElement('button');
  stockBtn.type = 'button';
  stockBtn.className = 't-sol-slot t-sol-stock-slot';
  stockBtn.dataset.slot = 'stock';
  if (stockCount > 0) {
    stockBtn.innerHTML = '<span class="sol-back-pattern" aria-hidden="true"></span>';
    stockBtn.setAttribute('aria-label', `Stock, ${stockCount} cards remaining, draw`);
  } else if (state?.waste?.length) {
    stockBtn.innerHTML = '<span class="sol-recycle-icon" aria-hidden="true">↻</span>';
    const redeals = state.options?.redeals ?? -1;
    const left = state.redealsLeft ?? -1;
    stockBtn.setAttribute('aria-label', `Recycle waste, ${redeals === -1 ? 'unlimited' : left} redeals left`);
  } else {
    stockBtn.classList.add('is-empty');
    stockBtn.setAttribute('aria-label', 'Stock empty');
  }
  const stockMove = drawMove || recycleMove;
  if (canPlay && stockMove) {
    stockBtn.classList.add(stockMove.type === 'recycle' ? 'is-recycle' : 'is-draw');
    stockBtn.addEventListener('click', () => onMove?.(stockMove));
  } else {
    stockBtn.disabled = true;
  }
  stockWrap.appendChild(stockBtn);
  top.appendChild(stockWrap);

  // Column 1: waste
  const wasteWrap = document.createElement('div');
  wasteWrap.className = 't-sol-pile t-sol-waste';
  const waste = Array.isArray(state?.waste) ? state.waste : [];
  if (!waste.length) {
    const slot = document.createElement('div');
    slot.className = 't-sol-slot t-sol-waste-slot is-empty';
    slot.setAttribute('aria-hidden', 'true');
    wasteWrap.appendChild(slot);
  } else {
    const shown = waste.slice(-Math.min(3, waste.length));
    shown.forEach((id, i) => {
      const isTop = i === shown.length - 1;
      const card = solCard(id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `t-sol-card sol-waste-card suit-${card.color}${isTop ? ' is-top' : ''}${i > 0 ? ' is-under' : ''}`;
      btn.dataset.cardId = String(id);
      btn.dataset.rank = String(card.rank);
      btn.dataset.suit = card.suit;
      btn.dataset.slot = 'waste';
      if (isTop && selected === 'waste') btn.classList.add('is-selected');
      if (isTop && !selected && canPlay && sources.has('waste')) btn.classList.add('is-source');
      if (isTop && selected && selected !== 'waste' && selectedDests) {
        // no moves into waste
      }
      btn.innerHTML = `<span class="sol-corner sol-corner-top"><span>${card.label}</span><span>${card.symbol}</span></span><span class="sol-big" aria-hidden="true">${card.symbol}</span><span class="sol-corner sol-corner-bottom"><span>${card.label}</span><span>${card.symbol}</span></span>`;
      const label = `${card.label} of ${card.suit}`;
      btn.setAttribute('aria-label', isTop ? `Waste top: ${label}${canPlay && sources.has('waste') ? ', can move' : ''}` : `Waste: ${label}`);
      if (isTop) {
        btn.addEventListener('click', () => {
          if (!canPlay) return;
          if (selected === 'waste') onSelectSolitaire?.(null);
          else if (sources.has('waste')) onSelectSolitaire?.('waste');
        });
      } else {
        btn.disabled = true;
      }
      wasteWrap.appendChild(btn);
    });
  }
  top.appendChild(wasteWrap);

  // Column 2: spacer
  const spacer = document.createElement('div');
  spacer.className = 't-sol-spacer';
  top.appendChild(spacer);

  // Columns 3-6: foundations
  for (let f = 0; f < 4; f += 1) {
    const foundation = Array.isArray(state?.foundations?.[f]) ? state.foundations[f] : [];
    const wrap = document.createElement('div');
    wrap.className = 't-sol-pile t-sol-foundation';
    const destKey = `foundation:${f}`;
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 't-sol-slot t-sol-foundation-slot';
    slot.dataset.foundation = String(f);
    const topCard = foundation.length ? foundation[foundation.length - 1] : null;
    if (topCard !== null) {
      const card = solCard(topCard);
      slot.classList.add(`suit-${card.color}`, 'has-card');
      slot.innerHTML = `<span class="sol-corner sol-corner-top"><span>${card.label}</span><span>${card.symbol}</span></span><span class="sol-big" aria-hidden="true">${card.symbol}</span><span class="sol-corner sol-corner-bottom"><span>${card.label}</span><span>${card.symbol}</span></span>`;
      slot.setAttribute('aria-label', `Foundation ${f + 1}: ${card.label} of ${card.suit}`);
    } else {
      slot.classList.add('is-empty');
      slot.innerHTML = '<span class="sol-foundation-mark" aria-hidden="true">♠</span>';
      slot.setAttribute('aria-label', `Foundation ${f + 1}: empty`);
    }
    const canDrop = Boolean(selected && selectedDests && selectedDests.has(destKey));
    if (canDrop) slot.classList.add('is-dest');
    if (!canPlay && !canDrop) slot.disabled = true;
    else {
      slot.addEventListener('click', () => {
        if (!canPlay) return;
        if (canDrop) onMove?.(selectedDests.get(destKey));
        else if (selected) onSelectSolitaire?.(null);
      });
    }
    wrap.appendChild(slot);
    top.appendChild(wrap);
  }
  root.appendChild(top);

  // Tableau: 7 columns
  const tableauEl = document.createElement('div');
  tableauEl.className = 't-sol-tableau';
  const tableau = Array.isArray(state?.tableau) ? state.tableau : [];
  for (let p = 0; p < 7; p += 1) {
    const column = Array.isArray(tableau[p]) ? tableau[p] : [];
    const colEl = document.createElement('div');
    colEl.className = 't-sol-column';
    colEl.dataset.pile = String(p);
    const destKey = `tableau:${p}`;
    const canDropColumn = Boolean(selected && selectedDests && selectedDests.has(destKey));

    if (!column.length) {
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = `t-sol-slot t-sol-column-slot is-empty${canDropColumn ? ' is-dest' : ''}`;
      slot.dataset.pile = String(p);
      slot.setAttribute('aria-label', `Empty tableau column ${p + 1}${canDropColumn ? ', move here' : ''}`);
      if (!canPlay) slot.disabled = true;
      else {
        slot.addEventListener('click', () => {
          if (canDropColumn) onMove?.(selectedDests.get(destKey));
          else if (selected) onSelectSolitaire?.(null);
        });
      }
      colEl.appendChild(slot);
    } else {
      column.forEach((entry, index) => {
        const card = solCard(entry.id);
        const sourceKey = entry.faceUp ? `tableau:${p}:${index}` : '';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `t-sol-card tableau-card${entry.faceUp ? ` suit-${card.color}` : ' is-facedown'}`;
        btn.dataset.cardId = String(entry.id);
        btn.dataset.rank = String(card.rank);
        btn.dataset.suit = card.suit;
        btn.dataset.pile = String(p);
        btn.dataset.index = String(index);
        btn.style.setProperty('--sol-step', entry.faceUp ? '0.25' : '0.13');
        if (index > 0) btn.classList.add('is-stacked');
        if (entry.faceUp) {
          btn.innerHTML = `<span class="sol-corner sol-corner-top"><span>${card.label}</span><span>${card.symbol}</span></span><span class="sol-big" aria-hidden="true">${card.symbol}</span><span class="sol-corner sol-corner-bottom"><span>${card.label}</span><span>${card.symbol}</span></span>`;
          btn.setAttribute('aria-label', `${card.label} of ${card.suit}, column ${p + 1}, card ${index + 1}${sourceKey && sources.has(sourceKey) ? ', can move' : ''}`);
        } else {
          btn.innerHTML = '<span class="sol-back-pattern" aria-hidden="true"></span>';
          btn.setAttribute('aria-label', `Face-down card, column ${p + 1}, card ${index + 1}`);
        }
        if (entry.faceUp && selected === sourceKey) btn.classList.add('is-selected');
        if (entry.faceUp && !selected && sourceKey && sources.has(sourceKey)) btn.classList.add('is-source');
        btn.disabled = !canPlay;
        colEl.appendChild(btn);
      });
      if (canDropColumn && column.length) colEl.classList.add('is-dest-column');
    }

    colEl.addEventListener('click', (event) => {
      if (!canPlay) return;
      event.stopPropagation();
      if (canDropColumn) {
        onMove?.(selectedDests.get(destKey));
        return;
      }
      const cardEl = event.target.closest('.t-sol-card');
      if (!cardEl) {
        if (selected) onSelectSolitaire?.(null);
        return;
      }
      const index = Number(cardEl.dataset.index);
      const entry = column[index];
      if (!entry || !entry.faceUp) {
        if (selected) onSelectSolitaire?.(null);
        return;
      }
      const sourceKey = `tableau:${p}:${index}`;
      if (selected === sourceKey) {
        onSelectSolitaire?.(null);
        return;
      }
      if (sources.has(sourceKey)) {
        onSelectSolitaire?.(sourceKey);
      } else if (selected) {
        onSelectSolitaire?.(null);
      }
    });
    tableauEl.appendChild(colEl);
  }
  root.appendChild(tableauEl);
  boardEl.appendChild(root);
}

export function renderBoard(boardEl, gameId, options = {}) {
  if (gameId === TIC_TAC_TOE) {
    renderTicTacToe(boardEl, options);
  } else if (gameId === CHECKERS) {
    renderCheckers(boardEl, options);
  } else if (gameId === CHESS) {
    renderChess(boardEl, options);
  } else if (gameId === GEM_MINER) {
    renderGemMiner(boardEl, options);
  } else if (gameId === XIANGQI) {
    renderXiangqi(boardEl, options);
  } else if (gameId === SIZIQI) {
    renderSiziqi(boardEl, options);
  } else if (gameId === SOLITAIRE) {
    renderSolitaire(boardEl, options);
  } else if (gameId === 'reversi') {
    render_reversi(boardEl, options);
  } else if (gameId === 'nine-mens-morris') {
    render_nineMensMorris(boardEl, options);
  } else if (gameId === 'backgammon') {
    render_backgammon(boardEl, options);
  } else if (gameId === 'dots-and-boxes') {
    render_dotsAndBoxes(boardEl, options);
  } else if (gameId === 'word-hunt') {
    render_wordHunt(boardEl, options);
  } else if (gameId === 'gin-rummy') {
    render_ginRummy(boardEl, options);
  } else if (gameId === 'battleship') {
    render_battleship(boardEl, options);
  } else if (gameId === 'crazy-eights') {
    render_crazyEights(boardEl, options);
  } else if (gameId === 'liars-dice') {
    render_liarsDice(boardEl, options);
  } else if (gameId === 'hearts') {
    render_hearts(boardEl, options);
  } else if (gameId === 'gomoku') {
    render_Gomoku(boardEl, options);
  } else if (gameId === 'mancala') {
    render_Mancala(boardEl, options);
  } else if (gameId === 'mastermind') {
    render_Mastermind(boardEl, options);
  } else if (gameId === 'quarto') {
    render_Quarto(boardEl, options);
  } else if (gameId === 'yacht') {
    render_Yacht(boardEl, options);
  } else if (gameId === 'spades') {
    render_Spades(boardEl, options);
  } else if (gameId === 'cribbage') {
    render_Cribbage(boardEl, options);
  } else if (gameId === 'dominoes') {
    render_Dominoes(boardEl, options);
  } else if (gameId === 'chinese-checkers') {
    render_ChineseCheckers(boardEl, options);
  } else if (gameId === 'mahjong-solitaire') {
    render_MahjongSolitaire(boardEl, options);
  } else if (gameId === 'pentago') {
    render_Pentago(boardEl, options);
  } else if (gameId === 'sudoku') {
    render_Sudoku(boardEl, options);
  } else if (gameId === 'peg-solitaire') {
    render_PegSolitaire(boardEl, options);
  } else if (gameId === 'set') {
    render_Set(boardEl, options);
  } else if (gameId === 'quoridor') {
    render_Quoridor(boardEl, options);
  } else if (gameId === 'go') {
    render_Go(boardEl, options);
  } else if (gameId === 'ludo') {
    render_Ludo(boardEl, options);
  } else if (gameId === 'word-duel') {
    render_WordDuel(boardEl, options);
  } else if (gameId === 'coup') {
    render_Coup(boardEl, options);
  } else if (gameId === 'hive') {
    render_Hive(boardEl, options);
  } else if (gameId === 'hex') {
    render_hex(boardEl, options);
  } else if (gameId === 'onitama') {
    render_onitama(boardEl, options);
  } else if (gameId === 'abalone') {
    render_abalone(boardEl, options);
  } else if (gameId === 'blokus') {
    render_blokus(boardEl, options);
  } else if (gameId === 'tsuro') {
    render_tsuro(boardEl, options);
  } else if (gameId === 'love-letter') {
    render_LoveLetter(boardEl, options);
  } else if (gameId === 'skull') {
    render_skull(boardEl, options);
  } else if (gameId === 'farkle') {
    render_farkle(boardEl, options);
  } else if (gameId === 'freecell') {
    render_freecell(boardEl, options);
  } else if (gameId === '2048') {
    render_Game2048(boardEl, options);
  } else if (gameId === 'kenken') {
    render_kenken(boardEl, options);
  } else if (gameId === 'spelling-bee') {
    render_SpellingBee(boardEl, options);
  } else {
    clear(boardEl);
  }
}

export { renderTicTacToe, renderCheckers, renderChess, renderGemMiner, renderXiangqi, renderSiziqi, renderSolitaire };
