import * as reversiArt from './art/reversi.js';
import * as nineMensMorrisArt from './art/nine-mens-morris.js';
import * as backgammonArt from './art/backgammon.js';
import * as dotsAndBoxesArt from './art/dots-and-boxes.js';
import * as wordHuntArt from './art/word-hunt.js';
import * as ginRummyArt from './art/gin-rummy.js';
import * as battleshipArt from './art/battleship.js';
import * as crazyEightsArt from './art/crazy-eights.js';
import * as liarsDiceArt from './art/liars-dice.js';
import * as heartsArt from './art/hearts.js';
import * as gomokuArt from './art/gomoku.js';
import * as mancalaArt from './art/mancala.js';
import * as mastermindArt from './art/mastermind.js';
import * as quartoArt from './art/quarto.js';
import * as yachtArt from './art/yacht.js';
import * as spadesArt from './art/spades.js';
import * as cribbageArt from './art/cribbage.js';
import * as dominoesArt from './art/dominoes.js';
import * as chineseCheckersArt from './art/chinese-checkers.js';
import * as mahjongSolitaireArt from './art/mahjong-solitaire.js';
import * as pentagoArt from './art/pentago.js';
import * as sudokuArt from './art/sudoku.js';
import * as pegSolitaireArt from './art/peg-solitaire.js';
import * as setGameArt from './art/set.js';
import * as goArt from './art/go.js';
import * as ludoArt from './art/ludo.js';
import * as quoridorArt from './art/quoridor.js';
import * as hiveArt from './art/hive.js';
import * as wordDuelArt from './art/word-duel.js';
import * as coupArt from './art/coup.js';
import * as hexArt from './art/hex.js';
import * as onitamaArt from './art/onitama.js';
import * as abaloneArt from './art/abalone.js';
import * as blokusArt from './art/blokus.js';
import * as tsuroArt from './art/tsuro.js';
import * as LoveLetterArt from './art/love-letter.js';
import * as skullArt from './art/skull.js';
import * as farkleArt from './art/farkle.js';
import * as freecellArt from './art/freecell.js';
import * as Game2048Art from './art/2048.js';
import * as kenkenArt from './art/kenken.js';
import * as SpellingBeeArt from './art/spelling-bee.js';
// Inline game artwork shared by home tiles and lobby table previews.

const CHESS_BACK_RANK = ['♜', '♞', '♝', '♛', '♚', '♝', '♞', '♜'];

function chessPieceRow(row, glyphs, cell, offset, baseline, size) {
  return glyphs
    .map(
      (glyph, col) =>
        `<text x="${offset + col * cell + cell / 2}" y="${offset + row * cell + baseline}" font-size="${size}">${glyph}</text>`
    )
    .join('');
}

function chessBoardRects(origin, size, light, dark) {
  const cell = size / 8;
  let out = '';
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      out += `<rect x="${origin + c * cell}" y="${origin + r * cell}" width="${cell}" height="${cell}" fill="${(r + c) % 2 === 0 ? light : dark}"/>`;
    }
  }
  return out;
}

const CHESS_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id="art-chess-board"><rect x="8" y="8" width="80" height="80" rx="12"/></clipPath>
    </defs>
    <g clip-path="url(#art-chess-board)">
      <rect x="8" y="8" width="80" height="80" fill="#3f4f80"/>
      ${chessBoardRects(8, 80, '#eadfc6', '#3f4f80')}
      <g font-family="'Segoe UI Symbol','Apple Symbols','Noto Sans Symbols 2','DejaVu Sans',serif" text-anchor="middle">
        <g fill="#fff6e2" stroke="rgba(20,28,52,.6)" stroke-width=".5" paint-order="stroke">
          ${chessPieceRow(7, CHESS_BACK_RANK, 10, 8, 8.6, 10)}
          ${chessPieceRow(6, Array(8).fill('♟'), 10, 8, 8.6, 10)}
        </g>
        <g fill="#101a33" stroke="rgba(255,255,255,.32)" stroke-width=".45" paint-order="stroke">
          ${chessPieceRow(0, CHESS_BACK_RANK, 10, 8, 8.6, 10)}
          ${chessPieceRow(1, Array(8).fill('♟'), 10, 8, 8.6, 10)}
        </g>
      </g>
    </g>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
  </svg>`;

// Revealed cells for the Gem Miner artwork: "col,row": clue number.
const GEM_ART_REVEALED = {
  '2,1': 1, '3,1': 1, '4,1': 2,
  '1,2': 1, '2,2': 0, '3,2': 1, '4,2': 2, '5,2': 1,
  '1,3': 1, '2,3': 1, '3,3': 2, '4,3': 0, '5,3': 1,
  '2,4': 1, '3,4': 2, '4,4': 1, '5,4': 2,
  '3,5': 1, '4,5': 1
};

function gemNumberColor(n) {
  if (n === 1) return '#9fd0ff';
  if (n === 2) return '#7ef0b2';
  return '#ff9f8a';
}

function gemArtSvg() {
  const origin = 8;
  const cell = 10;
  let tiles = `<rect x="8" y="8" width="80" height="80" fill="#1a2544"/>`;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const x = origin + c * cell + 1;
      const y = origin + r * cell + 1;
      const revealed = Object.prototype.hasOwnProperty.call(GEM_ART_REVEALED, `${c},${r}`);
      tiles += revealed
        ? `<rect x="${x}" y="${y}" width="8" height="8" rx="1.6" fill="#121c36" stroke="rgba(94,234,212,.14)" stroke-width=".5"/>`
        : `<rect x="${x}" y="${y}" width="8" height="8" rx="1.6" fill="#27375e" stroke="rgba(255,255,255,.08)" stroke-width=".5"/>`;
    }
  }
  const numbers = Object.entries(GEM_ART_REVEALED)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => {
      const [c, r] = key.split(',').map(Number);
      return `<text x="${origin + c * cell + 5}" y="${origin + r * cell + 7.1}" text-anchor="middle" font-size="5.6" font-weight="800" fill="${gemNumberColor(n)}">${n}</text>`;
    })
    .join('');

  const gem = (cx, cy, fill, r = 3.1) =>
    `<g><polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}" fill="${fill}" stroke="rgba(255,255,255,.55)" stroke-width=".4"/><path d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}" stroke="rgba(255,255,255,.32)" stroke-width=".35" fill="none"/></g>`;

  return `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="art-gem-cyan" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#c7fff9"/>
          <stop offset="1" stop-color="#2dd4bf"/>
        </linearGradient>
        <linearGradient id="art-gem-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff2bd"/>
          <stop offset="1" stop-color="#f6a723"/>
        </linearGradient>
        <linearGradient id="art-gem-violet" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#e4d4ff"/>
          <stop offset="1" stop-color="#8b5cf6"/>
        </linearGradient>
      </defs>
      ${tiles}
      ${numbers}
      ${gem(13 + 6 * cell, 13 + 2 * cell, 'url(#art-gem-cyan)')}
      ${gem(13 + 6 * cell, 13 + 5 * cell, 'url(#art-gem-gold)', 2.7)}
      ${gem(13 + 1 * cell, 13 + 6 * cell, 'url(#art-gem-violet)', 2.7)}
      <g stroke="#ffd27a" stroke-width=".7" stroke-linecap="round" opacity=".85">
        <path d="M${13 + 6 * cell + 4} ${13 + 2 * cell - 3.6}v2.2M${13 + 6 * cell + 2.9} ${13 + 2 * cell - 2.5}h2.2"/>
      </g>
      <!-- Flag on a hidden tile -->
      <g>
        <path d="M${13 + 1 * cell} ${13 + 3 * cell + 3.4}v-6.6" stroke="#d7e2ff" stroke-width=".8" stroke-linecap="round"/>
        <path d="M${13 + 1 * cell} ${13 + 3 * cell - 3.2}l4.6 1.6-4.6 1.7z" fill="#fb7185"/>
      </g>
      <!-- Mine marker -->
      <g transform="translate(${13 + 6 * cell} ${13 + 6 * cell})">
        <circle r="3.2" fill="#0b1226" stroke="rgba(255,255,255,.25)" stroke-width=".5"/>
        <g stroke="rgba(255,255,255,.35)" stroke-width=".5">
          <path d="M-4.2 0h8.4M0 -4.2v8.4M-3 -3l6 6M3 -3l-6 6"/>
        </g>
        <circle cx="-1" cy="-1" r=".9" fill="rgba(255,255,255,.6)"/>
      </g>
      <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
    </svg>`;
}


function xiangqiGridSvg(origin, w, h, stroke = 'rgba(60,40,20,.55)', sw = 0.7) {
  const cols = 9;
  const rows = 10;
  const x0 = origin;
  const y0 = origin;
  const cw = w / (cols - 1);
  const ch = h / (rows - 1);
  const lines = [];
  for (let r = 0; r < rows; r += 1) {
    lines.push(`<path d="M${x0} ${y0 + r * ch}H${x0 + w}"/>`);
  }
  for (let c = 0; c < cols; c += 1) {
    if (c === 0 || c === cols - 1) {
      lines.push(`<path d="M${x0 + c * cw} ${y0}V${y0 + h}"/>`);
    } else {
      lines.push(`<path d="M${x0 + c * cw} ${y0}V${y0 + 4 * ch}M${x0 + c * cw} ${y0 + 5 * ch}V${y0 + h}"/>`);
    }
  }
  const palace = [
    `M${x0 + 3 * cw} ${y0}L${x0 + 5 * cw} ${y0 + 2 * ch}M${x0 + 5 * cw} ${y0}L${x0 + 3 * cw} ${y0 + 2 * ch}`,
    `M${x0 + 3 * cw} ${y0 + 7 * ch}L${x0 + 5 * cw} ${y0 + 9 * ch}M${x0 + 5 * cw} ${y0 + 7 * ch}L${x0 + 3 * cw} ${y0 + 9 * ch}`
  ];
  return `<g fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round">${lines.join('')}<path d="${palace.join('')}"/></g>`;
}

const XIANGQI_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <rect x="8" y="8" width="80" height="80" rx="12" fill="#d7b07a"/>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(60,40,20,.4)" stroke-width="1.4"/>
    ${xiangqiGridSvg(13, 70, 70, 'rgba(60,40,20,.55)', 0.7)}
    <text x="48" y="47" text-anchor="middle" font-size="6" fill="rgba(80,45,20,.5)" font-family="'Iowan Old Style',serif" font-style="italic">楚河 · 汉界</text>
    <g font-family="'Songti SC','Noto Serif SC','STSong',serif" text-anchor="middle" font-weight="700">
      <g fill="#b91c1c"><circle cx="13" cy="83" r="4.6" fill="#f5e4c3" stroke="#b91c1c" stroke-width=".8"/><text x="13" y="84.8" font-size="5.6">车</text><circle cx="83" cy="83" r="4.6" fill="#f5e4c3" stroke="#b91c1c" stroke-width=".8"/><text x="83" y="84.8" font-size="5.6">车</text><circle cx="48" cy="83" r="4.6" fill="#f5e4c3" stroke="#b91c1c" stroke-width=".8"/><text x="48" y="84.8" font-size="5.6">帅</text><circle cx="30.5" cy="73" r="4.6" fill="#f5e4c3" stroke="#b91c1c" stroke-width=".8"/><text x="30.5" y="74.8" font-size="5.6">炮</text></g>
      <g fill="#1f2937"><circle cx="48" cy="13" r="4.6" fill="#f5e4c3" stroke="#1f2937" stroke-width=".8"/><text x="48" y="14.8" font-size="5.6">将</text><circle cx="30.5" cy="23" r="4.6" fill="#f5e4c3" stroke="#1f2937" stroke-width=".8"/><text x="30.5" y="24.8" font-size="5.6">炮</text><circle cx="13" cy="43" r="4.6" fill="#f5e4c3" stroke="#1f2937" stroke-width=".8"/><text x="13" y="44.8" font-size="5.6">卒</text><circle cx="83" cy="23" r="4.6" fill="#f5e4c3" stroke="#1f2937" stroke-width=".8"/><text x="83" y="24.8" font-size="5.6">马</text></g>
    </g>
  </svg>`;


const SIZIQI_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="art-sizi-blue" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#2f5cb8"/>
        <stop offset="1" stop-color="#162c62"/>
      </linearGradient>
    </defs>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="url(#art-sizi-blue)"/>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
    ${Array.from({ length: 6 }, (_, r) =>
      Array.from({ length: 7 }, (_, c) => {
        const cx = 14 + c * 11.3;
        const cy = 16 + r * 12.8;
        const filled =
          (r === 5 && c === 3) || (r === 4 && c === 3) || (r === 3 && c === 4) || (r === 4 && c === 4) || (r === 5 && c === 5)
            ? 'red'
            : (r === 5 && c === 4) || (r === 4 && c === 5) || (r === 5 && c === 2) || (r === 3 && c === 3)
              ? 'yellow'
              : null;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.6" fill="${filled === 'red' ? '#f87171' : filled === 'yellow' ? '#fbbf24' : '#0c1735'}" stroke="rgba(255,255,255,${filled ? '.3' : '.12'})" stroke-width=".6"/>`;
      }).join('')
    ).join('')}
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(94,234,212,.25)" stroke-width="1"/>
  </svg>`;


const SOLITAIRE_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <rect x="8" y="8" width="80" height="80" rx="12" fill="#123b2e"/>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(94,234,212,.25)" stroke-width="1.4"/>
    <g>
      <rect x="14" y="16" width="17" height="24" rx="3" fill="#1e3a8a" stroke="#93c5fd" stroke-width="1"/>
      <path d="M17 20h11M17 24h11M17 28h11" stroke="rgba(147,197,253,.45)" stroke-width="1"/>
      <rect x="34" y="16" width="17" height="24" rx="3" fill="#f8f3e6" stroke="#cbd5e1" stroke-width=".8"/>
      <text x="37" y="24" font-size="7" font-weight="700" fill="#b91c1c">A</text>
      <text x="42.5" y="36" text-anchor="middle" font-size="12" fill="#b91c1c">♥</text>
      <rect x="55" y="16" width="17" height="24" rx="3" fill="#f8f3e6" stroke="#cbd5e1" stroke-width=".8"/>
      <text x="58" y="24" font-size="7" font-weight="700" fill="#1f2937">K</text>
      <text x="63.5" y="36" text-anchor="middle" font-size="11" fill="#1f2937">♠</text>
    </g>
    <g>
      <rect x="14" y="48" width="17" height="24" rx="3" fill="#1e3a8a" stroke="#93c5fd" stroke-width="1"/>
      <rect x="17" y="52" width="11" height="16" rx="2" fill="none" stroke="rgba(147,197,253,.5)" stroke-width="1"/>
      <rect x="34" y="48" width="17" height="24" rx="3" fill="#1e3a8a" stroke="#93c5fd" stroke-width="1"/>
      <rect x="37" y="52" width="11" height="16" rx="2" fill="none" stroke="rgba(147,197,253,.5)" stroke-width="1"/>
      <rect x="34" y="58" width="17" height="24" rx="3" fill="#f8f3e6" stroke="#cbd5e1" stroke-width=".8"/>
      <text x="37" y="66" font-size="7" font-weight="700" fill="#b91c1c">7</text>
      <text x="42.5" y="78" text-anchor="middle" font-size="12" fill="#b91c1c">♦</text>
      <rect x="55" y="48" width="17" height="24" rx="3" fill="#1e3a8a" stroke="#93c5fd" stroke-width="1"/>
      <rect x="58" y="52" width="11" height="16" rx="2" fill="none" stroke="rgba(147,197,253,.5)" stroke-width="1"/>
    </g>
  </svg>`;

const EUCHRE_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="art-euchre-felt" cx="50%" cy="46%" r="72%">
        <stop offset="0" stop-color="#2f8a68"/>
        <stop offset="0.55" stop-color="#1a5a49"/>
        <stop offset="1" stop-color="#0d2f2c"/>
      </radialGradient>
      <linearGradient id="art-euchre-card" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fffdf5"/>
        <stop offset="1" stop-color="#efe6d2"/>
      </linearGradient>
    </defs>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="url(#art-euchre-felt)"/>
    <ellipse cx="48" cy="49" rx="29" ry="22" fill="rgba(4,20,18,.26)" stroke="rgba(255,222,160,.28)" stroke-width=".8"/>
    <g>
      <g transform="translate(48 15)"><rect x="-6" y="-4" width="12" height="8" rx="1.6" fill="#1e3a8a" stroke="#93c5fd" stroke-width=".6"/></g>
      <g transform="translate(48 19)"><rect x="-6" y="-4" width="12" height="8" rx="1.6" fill="#1e3a8a" stroke="#93c5fd" stroke-width=".6"/><rect x="-3.4" y="-2.2" width="6.8" height="4.4" rx=".8" fill="none" stroke="rgba(147,197,253,.5)" stroke-width=".5"/></g>
    </g>
    <g transform="translate(17 49) rotate(-90)">
      <rect x="-5.4" y="-3.8" width="10.8" height="7.6" rx="1.5" fill="#1e3a8a" stroke="#93c5fd" stroke-width=".6"/>
      <rect x="-3" y="-2.1" width="6" height="4.2" rx=".7" fill="none" stroke="rgba(147,197,253,.5)" stroke-width=".5"/>
    </g>
    <g transform="translate(79 49) rotate(90)">
      <rect x="-5.4" y="-3.8" width="10.8" height="7.6" rx="1.5" fill="#1e3a8a" stroke="#93c5fd" stroke-width=".6"/>
      <rect x="-3" y="-2.1" width="6" height="4.2" rx=".7" fill="none" stroke="rgba(147,197,253,.5)" stroke-width=".5"/>
    </g>
    <g transform="translate(42 38) rotate(-9)">
      <rect x="-8" y="-11" width="16" height="22" rx="2.4" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".7"/>
      <text x="-5.8" y="-4.6" font-size="5.4" font-weight="700" fill="#1f2937">A</text>
      <text x="0" y="4.8" text-anchor="middle" font-size="10" fill="#1f2937">♠</text>
    </g>
    <g transform="translate(55 41) rotate(8)">
      <rect x="-8" y="-11" width="16" height="22" rx="2.4" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".7"/>
      <text x="-5.8" y="-4.6" font-size="5.4" font-weight="700" fill="#b91c1c">K</text>
      <text x="0" y="4.8" text-anchor="middle" font-size="10" fill="#b91c1c">♥</text>
    </g>
    <g>
      <g transform="translate(31 67) rotate(-8)"><rect x="-6" y="-9" width="12" height="18" rx="2" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".6"/><text x="-4.2" y="-3.6" font-size="4.4" font-weight="700" fill="#1f2937">9</text><text x="0" y="3.8" text-anchor="middle" font-size="7" fill="#1f2937">♠</text></g>
      <g transform="translate(39 69) rotate(-3)"><rect x="-6" y="-9" width="12" height="18" rx="2" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".6"/><text x="-4.2" y="-3.6" font-size="4.4" font-weight="700" fill="#b91c1c">10</text><text x="0" y="3.8" text-anchor="middle" font-size="7" fill="#b91c1c">♥</text></g>
      <g transform="translate(47 70)"><rect x="-6" y="-9" width="12" height="18" rx="2" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".6"/><text x="-4.2" y="-3.6" font-size="4.4" font-weight="700" fill="#1f2937">J</text><text x="0" y="3.8" text-anchor="middle" font-size="7" fill="#1f2937">♣</text></g>
      <g transform="translate(55 69) rotate(3)"><rect x="-6" y="-9" width="12" height="18" rx="2" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".6"/><text x="-4.2" y="-3.6" font-size="4.4" font-weight="700" fill="#b91c1c">Q</text><text x="0" y="3.8" text-anchor="middle" font-size="7" fill="#b91c1c">♦</text></g>
      <g transform="translate(63 67) rotate(8)"><rect x="-6" y="-9" width="12" height="18" rx="2" fill="url(#art-euchre-card)" stroke="#cbd5e1" stroke-width=".6"/><text x="-4.2" y="-3.6" font-size="4.4" font-weight="700" fill="#1f2937">K</text><text x="0" y="3.8" text-anchor="middle" font-size="7" fill="#1f2937">♠</text></g>
    </g>
    <circle cx="72" cy="28" r="6" fill="#f6c453" stroke="#7c4a12" stroke-width="1"/>
    <text x="72" y="30.2" text-anchor="middle" font-size="6.6" font-weight="800" fill="#3b2408">D</text>
    <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
  </svg>`;

export const GAME_ART = {
  'tic-tac-toe': `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="88" height="88" rx="20" fill="rgba(255,180,84,.06)"/>
      <g stroke="rgba(166,190,255,.34)" stroke-width="3.5" stroke-linecap="round">
        <path d="M32 12v72M64 12v72M12 32h72M12 64h72"/>
      </g>
      <g fill="none" stroke-width="5.5" stroke-linecap="round">
        <g stroke="#ffbe63">
          <path d="M8 8l16 16M24 8 8 24"/>
          <path d="M40 40l16 16M56 40 40 56"/>
          <path d="M72 72l16 16M88 72 72 88"/>
        </g>
        <g stroke="#5eead4">
          <circle cx="80" cy="16" r="9.5"/>
          <circle cx="16" cy="80" r="9.5"/>
        </g>
      </g>
    </svg>`,
  checkers: `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="art-chk-cream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff1d6"/>
          <stop offset="1" stop-color="#d9a45f"/>
        </linearGradient>
        <linearGradient id="art-chk-coral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ff9b8a"/>
          <stop offset="1" stop-color="#c43d49"/>
        </linearGradient>
        <clipPath id="art-chk-board"><rect x="8" y="8" width="80" height="80" rx="12"/></clipPath>
      </defs>
      <g clip-path="url(#art-chk-board)">
        <rect x="8" y="8" width="80" height="80" fill="#0d1830"/>
        <g fill="#22345c">
          <rect x="8" y="8" width="20" height="20"/><rect x="48" y="8" width="20" height="20"/>
          <rect x="28" y="28" width="20" height="20"/><rect x="68" y="28" width="20" height="20"/>
          <rect x="8" y="48" width="20" height="20"/><rect x="48" y="48" width="20" height="20"/>
          <rect x="28" y="68" width="20" height="20"/><rect x="68" y="68" width="20" height="20"/>
        </g>
        <g fill="url(#art-chk-coral)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="18" r="7.6"/><circle cx="78" cy="18" r="7.6"/>
          <circle cx="18" cy="38" r="7.6"/><circle cx="58" cy="38" r="7.6"/>
        </g>
        <g fill="url(#art-chk-cream)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="58" r="7.6"/><circle cx="78" cy="58" r="7.6"/>
          <circle cx="18" cy="78" r="7.6"/><circle cx="58" cy="78" r="7.6"/>
        </g>
        <g fill="none" stroke="rgba(0,0,0,.24)" stroke-width="1.4">
          <circle cx="38" cy="18" r="4.3"/><circle cx="78" cy="18" r="4.3"/>
          <circle cx="18" cy="38" r="4.3"/><circle cx="58" cy="38" r="4.3"/>
          <circle cx="38" cy="58" r="4.3"/><circle cx="78" cy="58" r="4.3"/>
          <circle cx="18" cy="78" r="4.3"/><circle cx="58" cy="78" r="4.3"/>
        </g>
      </g>
      <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
    </svg>`,
  chess: CHESS_ART,
  'gem-miner': gemArtSvg(),
  xiangqi: XIANGQI_ART,
  siziqi: SIZIQI_ART,
  solitaire: SOLITAIRE_ART,
  euchre: EUCHRE_ART
};

const EXTRA_ART = {
  'reversi': reversiArt.art,
  'nine-mens-morris': nineMensMorrisArt.art,
  'backgammon': backgammonArt.art,
  'dots-and-boxes': dotsAndBoxesArt.art,
  'word-hunt': wordHuntArt.art,
  'gin-rummy': ginRummyArt.art,
  'battleship': battleshipArt.art,
  'crazy-eights': crazyEightsArt.art,
  'liars-dice': liarsDiceArt.art,
  hearts: heartsArt.art,
  'gomoku': gomokuArt.art,
  'mancala': mancalaArt.art,
  'mastermind': mastermindArt.art,
  'quarto': quartoArt.art,
  'yacht': yachtArt.art,
  'spades': spadesArt.art,
  'cribbage': cribbageArt.art,
  'dominoes': dominoesArt.art,
  'chinese-checkers': chineseCheckersArt.art,
  'mahjong-solitaire': mahjongSolitaireArt.art,
  'pentago': pentagoArt.art,
  'sudoku': sudokuArt.art,
  'peg-solitaire': pegSolitaireArt.art,
  'set': setGameArt.art,
  go: goArt.art,
  ludo: ludoArt.art,
  quoridor: quoridorArt.art,
  hive: hiveArt.art,
  'word-duel': wordDuelArt.art,
  coup: coupArt.art,
  'hex': hexArt.art,
  'onitama': onitamaArt.art,
  'abalone': abaloneArt.art,
  'blokus': blokusArt.art,
  'tsuro': tsuroArt.art,
  'love-letter': LoveLetterArt.art,
  'skull': skullArt.art,
  'farkle': farkleArt.art,
  'freecell': freecellArt.art,
  '2048': Game2048Art.art,
  'kenken': kenkenArt.art,
  'spelling-bee': SpellingBeeArt.art
};

const EXTRA_MINI = {
  'reversi': reversiArt.mini,
  'nine-mens-morris': nineMensMorrisArt.mini,
  'backgammon': backgammonArt.mini,
  'dots-and-boxes': dotsAndBoxesArt.mini,
  'word-hunt': wordHuntArt.mini,
  'gin-rummy': ginRummyArt.mini,
  'battleship': battleshipArt.mini,
  'crazy-eights': crazyEightsArt.mini,
  'liars-dice': liarsDiceArt.mini,
  hearts: heartsArt.mini,
  'gomoku': gomokuArt.mini,
  'mancala': mancalaArt.mini,
  'mastermind': mastermindArt.mini,
  'quarto': quartoArt.mini,
  'yacht': yachtArt.mini,
  'spades': spadesArt.mini,
  'cribbage': cribbageArt.mini,
  'dominoes': dominoesArt.mini,
  'chinese-checkers': chineseCheckersArt.mini,
  'mahjong-solitaire': mahjongSolitaireArt.mini,
  'pentago': pentagoArt.mini,
  'sudoku': sudokuArt.mini,
  'peg-solitaire': pegSolitaireArt.mini,
  'set': setGameArt.mini,
  go: goArt.mini,
  ludo: ludoArt.mini,
  quoridor: quoridorArt.mini,
  hive: hiveArt.mini,
  'word-duel': wordDuelArt.mini,
  coup: coupArt.mini,
  'hex': hexArt.mini,
  'onitama': onitamaArt.mini,
  'abalone': abaloneArt.mini,
  'blokus': blokusArt.mini,
  'tsuro': tsuroArt.mini,
  'love-letter': LoveLetterArt.mini,
  'skull': skullArt.mini,
  'farkle': farkleArt.mini,
  'freecell': freecellArt.mini,
  '2048': Game2048Art.mini,
  'kenken': kenkenArt.mini,
  'spelling-bee': SpellingBeeArt.mini
};

Object.assign(GAME_ART, EXTRA_ART);

export function gameArt(gameId) {
  return GAME_ART[gameId] || GAME_ART['tic-tac-toe'];
}

export function miniBoardSvg(gameId) {
  if (EXTRA_MINI[gameId]) return EXTRA_MINI[gameId];
  if (gameId === 'chess') {
    const tiles = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        tiles.push(
          `<rect x="${c * 8}" y="${r * 8}" width="8" height="8" fill="${(r + c) % 2 === 0 ? '#eadfc6' : '#3f4f80'}"/>`
        );
      }
    }
    const pieces = [];
    for (let c = 0; c < 8; c += 1) {
      const x = c * 8 + 4;
      const back = CHESS_BACK_RANK[c];
      pieces.push(
        `<text x="${x}" y="6.3" text-anchor="middle" font-size="6.4" fill="#101a33" stroke="rgba(255,255,255,.35)" stroke-width=".3" paint-order="stroke">${back}</text>`
      );
      pieces.push(
        `<text x="${x}" y="14.3" text-anchor="middle" font-size="6" fill="#101a33" stroke="rgba(255,255,255,.35)" stroke-width=".3" paint-order="stroke">♟</text>`
      );
      pieces.push(
        `<text x="${x}" y="54.3" text-anchor="middle" font-size="6" fill="#fff6e2" stroke="rgba(20,28,52,.6)" stroke-width=".35" paint-order="stroke">♟</text>`
      );
      pieces.push(
        `<text x="${x}" y="62.3" text-anchor="middle" font-size="6.4" fill="#fff6e2" stroke="rgba(20,28,52,.6)" stroke-width=".35" paint-order="stroke">${back}</text>`
      );
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="8" fill="#3f4f80"/>${tiles.join('')}<g font-family="'Segoe UI Symbol','Apple Symbols','Noto Sans Symbols 2','DejaVu Sans',serif">${pieces.join('')}</g></svg>`;
  }
  if (gameId === 'gem-miner') {
    const tiles = [`<rect width="64" height="64" rx="8" fill="#1a2544"/>`];
    const marks = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const revealed = Object.prototype.hasOwnProperty.call(GEM_ART_REVEALED, `${c},${r}`);
        const x = c * 8 + 0.8;
        const y = r * 8 + 0.8;
        tiles.push(
          revealed
            ? `<rect x="${x}" y="${y}" width="6.4" height="6.4" rx="1.3" fill="#111a33" stroke="rgba(94,234,212,.18)" stroke-width=".4"/>`
            : `<rect x="${x}" y="${y}" width="6.4" height="6.4" rx="1.3" fill="#2a3a63" stroke="rgba(255,255,255,.08)" stroke-width=".4"/>`
        );
        const clue = GEM_ART_REVEALED[`${c},${r}`];
        if (clue) {
          marks.push(
            `<text x="${c * 8 + 4}" y="${r * 8 + 5.7}" text-anchor="middle" font-size="4.2" font-weight="800" fill="${gemNumberColor(clue)}">${clue}</text>`
          );
        }
      }
    }
    const diamond = (c, r, fill, size = 2.3) =>
      `<polygon points="${c * 8 + 4},${r * 8 + 4 - size} ${c * 8 + 4 + size},${r * 8 + 4} ${c * 8 + 4},${r * 8 + 4 + size} ${c * 8 + 4 - size},${r * 8 + 4}" fill="${fill}" stroke="rgba(255,255,255,.55)" stroke-width=".35"/>`;
    marks.push(diamond(6, 2, '#5eead4'));
    marks.push(diamond(6, 5, '#ffb454', 2));
    marks.push(diamond(1, 6, '#a78bfa', 2));
    marks.push(
      `<g><path d="M${1 * 8 + 4} ${3 * 8 + 6.4}v-5" stroke="#d7e2ff" stroke-width=".6" stroke-linecap="round"/><path d="M${1 * 8 + 4} ${3 * 8 + 1.6}l3.4 1.2-3.4 1.2z" fill="#fb7185"/></g>`
    );
    marks.push(
      `<g transform="translate(${6 * 8 + 4} ${6 * 8 + 4})"><circle r="2.3" fill="#0b1226" stroke="rgba(255,255,255,.25)" stroke-width=".4"/><path d="M-3 0h6M0 -3v6" stroke="rgba(255,255,255,.35)" stroke-width=".4"/></g>`
    );
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${tiles.join('')}${marks.join('')}</svg>`;
  }
  if (gameId === 'xiangqi') {
    const tiles = [`<rect width="64" height="64" rx="8" fill="#d7b07a"/>`];
    tiles.push(xiangqiGridSvg(4, 56, 56, 'rgba(60,40,20,.6)', 0.55));
    const pieces = [
      [4, 60, '车', '#b91c1c'],
      [60, 60, '车', '#b91c1c'],
      [32, 60, '帅', '#b91c1c'],
      [32, 4, '将', '#1f2937'],
      [22, 13, '炮', '#1f2937'],
      [42, 13, '炮', '#1f2937'],
      [4, 32, '卒', '#1f2937'],
      [60, 32, '马', '#b91c1c']
    ];
    for (const [cx, cy, glyph, color] of pieces) {
      tiles.push(
        `<g font-family="'Songti SC','Noto Serif SC','STSong',serif" text-anchor="middle" font-weight="700"><circle cx="${cx}" cy="${cy}" r="3.9" fill="#f5e4c3" stroke="${color}" stroke-width=".7"/><text x="${cx}" y="${cy + 1.4}" font-size="4.8" fill="${color}">${glyph}</text></g>`
      );
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${tiles.join('')}</svg>`;
  }
  if (gameId === 'siziqi') {
    const cells = [`<rect width="64" height="64" rx="8" fill="#1f3f86"/>`];
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const cx = 7.3 + c * 8.2;
        const cy = 8.3 + r * 9.5;
        const fill =
          (r === 5 && [2, 3, 4].includes(c)) || (r === 4 && c === 3)
            ? '#f87171'
            : (r === 5 && c === 1) || (r === 4 && c === 2) || (r === 3 && c === 3) || (r === 4 && c === 4)
              ? '#fbbf24'
              : '#0b1633';
        cells.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.1" fill="${fill}" stroke="rgba(255,255,255,.18)" stroke-width=".4"/>`);
      }
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${cells.join('')}</svg>`;
  }
  if (gameId === 'euchre') {
    const back = (x, y, rot = 0) =>
      `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-4" y="-5.6" width="8" height="11.2" rx="1.4" fill="#1e3a8a" stroke="#93c5fd" stroke-width=".6"/><rect x="-2.4" y="-3.6" width="4.8" height="7.2" rx=".8" fill="none" stroke="rgba(147,197,253,.55)" stroke-width=".5"/></g>`;
    const face = (x, y, rank, suit, color, rot = 0) =>
      `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-5" y="-7" width="10" height="14" rx="1.6" fill="#faf5e8" stroke="#cbd5e1" stroke-width=".5"/><text x="-3.2" y="-2.8" font-size="3.6" font-weight="700" fill="${color}">${rank}</text><text x="0" y="3.4" text-anchor="middle" font-size="6" fill="${color}">${suit}</text></g>`;
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="8" fill="#145243"/>
      <rect x="2" y="2" width="60" height="60" rx="7" fill="none" stroke="rgba(255,205,120,.45)" stroke-width="1"/>
      <ellipse cx="32" cy="32" rx="18" ry="14" fill="rgba(4,20,18,.24)"/>
      ${back(32, 10)}${back(32, 14, -12)}${back(10, 32)}${back(13, 36, -14)}${back(54, 32, 12)}${back(51, 36, 18)}
      ${face(25, 32, 'A', '♠', '#1f2937', -8)}
      ${face(37, 31, 'K', '♥', '#b91c1c', 7)}
      ${face(30, 51, 'J', '♣', '#1f2937', 0)}
      <circle cx="48" cy="49" r="3.4" fill="#f6c453" stroke="#7c4a12" stroke-width=".8"/>
      <text x="48" y="50.8" text-anchor="middle" font-size="4.2" font-weight="800" fill="#3b2408">D</text>
    </svg>`;
  }
  if (gameId === 'solitaire') {
    const cards = [
      [5, 7, '#1e3a8a', '#93c5fd'],
      [20, 7, '#f8f3e6', '#cbd5e1'],
      [35, 7, '#f8f3e6', '#cbd5e1'],
      [5, 33, '#1e3a8a', '#93c5fd'],
      [20, 33, '#f8f3e6', '#cbd5e1'],
      [35, 33, '#1e3a8a', '#93c5fd']
    ];
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="8" fill="#123b2e"/>
      ${cards.map(([x, y, fill, stroke], i) => `<g><rect x="${x}" y="${y}" width="15" height="21" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width=".7"/>${fill === '#1e3a8a' ? `<rect x="${x + 3}" y="${y + 3}" width="9" height="15" rx="1.5" fill="none" stroke="rgba(147,197,253,.45)" stroke-width=".7"/>` : `<text x="${x + 3}" y="${y + 8.5}" font-size="5" font-weight="700" fill="${i % 2 ? '#b91c1c' : '#1f2937'}">${i % 2 ? 'A' : 'K'}</text><text x="${x + 7.5}" y="${y + 16}" text-anchor="middle" font-size="8" fill="${i % 2 ? '#b91c1c' : '#1f2937'}">${i % 2 ? '♥' : '♠'}</text>`}</g>`).join('')}
    </svg>`;
  }
  if (gameId === 'checkers') {
    const tiles = [];
    const pieces = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if ((r + c) % 2 === 0) continue;
        tiles.push(`<rect x="${c * 8}" y="${r * 8}" width="8" height="8" fill="#2a3764"/>`);
        const seat = r <= 2 ? 1 : r >= 5 ? 0 : null;
        if (seat !== null) {
          pieces.push(
            `<circle cx="${c * 8 + 4}" cy="${r * 8 + 4}" r="2.9" fill="${seat === 1 ? '#35d6c4' : '#f6c453'}" stroke="rgba(0,0,0,.35)" stroke-width=".5"/>`
          );
        }
      }
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="8" fill="#9aa7d0"/>${tiles.join('')}${pieces.join('')}</svg>`;
  }
  return `
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="8" fill="#121c3a"/>
      <g stroke="rgba(166,190,255,.35)" stroke-width="2.4" stroke-linecap="round">
        <path d="M21.3 8v48M42.7 8v48M8 21.3h48M8 42.7h48"/>
      </g>
      <g fill="none" stroke-width="3.6" stroke-linecap="round">
        <g stroke="#ffbe63"><path d="M6 6l10 10M16 6 6 16"/><path d="M27 27l10 10M37 27 27 37"/></g>
        <g stroke="#5eead4"><circle cx="53" cy="11" r="5.6"/><circle cx="11" cy="53" r="5.6"/></g>
      </g>
    </svg>`;
}
