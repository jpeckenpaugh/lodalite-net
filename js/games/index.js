// Registry of pure game engines. Host UI imports getEngine or ENGINES.
import { ticTacToe } from './tic-tac-toe.js';
import { checkers } from './checkers.js';
import { chess } from './chess.js';
import { gemMiner } from './gem-miner.js';
import { xiangqi } from './xiangqi.js';
import { siziqi } from './siziqi.js';
import { solitaire } from './solitaire.js';
import { euchre } from './euchre.js';
import { battleship } from './battleship.js';
import { crazyEights } from './crazy-eights.js';
import { liarsDice } from './liars-dice.js';
import { hearts } from './hearts.js';
import { ginRummy } from './gin-rummy.js';
import { wordHunt } from './word-hunt.js';
import { dotsAndBoxes } from './dots-and-boxes.js';
import { backgammon } from './backgammon.js';
import { nineMensMorris } from './nine-mens-morris.js';
import { reversi } from './reversi.js';
import { mahjongSolitaire } from './mahjong-solitaire.js';
import { chineseCheckers } from './chinese-checkers.js';
import { dominoes } from './dominoes.js';
import { cribbage } from './cribbage.js';
import { spades } from './spades.js';
import { yacht } from './yacht.js';
import { quarto } from './quarto.js';
import { mastermind } from './mastermind.js';
import { mancala } from './mancala.js';
import { gomoku } from './gomoku.js';

export { ticTacToe, checkers, chess, gemMiner, xiangqi, siziqi, solitaire, euchre, reversi, nineMensMorris, backgammon, dotsAndBoxes, wordHunt, ginRummy, battleship, crazyEights, liarsDice, hearts, gomoku, mancala, mastermind, quarto, yacht, spades, cribbage, dominoes, chineseCheckers, mahjongSolitaire };

export const ENGINES = {
  'tic-tac-toe': ticTacToe,
  checkers,
  chess,
  'gem-miner': gemMiner,
  xiangqi,
  siziqi,
  solitaire,
  euchre,
  'reversi': reversi,
  'nine-mens-morris': nineMensMorris,
  'backgammon': backgammon,
  'dots-and-boxes': dotsAndBoxes,
  'word-hunt': wordHunt,
  'gin-rummy': ginRummy,
  'battleship': battleship,
  'crazy-eights': crazyEights,
  'liars-dice': liarsDice,
  hearts,
  'gomoku': gomoku,
  'mancala': mancala,
  'mastermind': mastermind,
  'quarto': quarto,
  'yacht': yacht,
  'spades': spades,
  'cribbage': cribbage,
  'dominoes': dominoes,
  'chinese-checkers': chineseCheckers,
  'mahjong-solitaire': mahjongSolitaire
};

export function getEngine(id) {
  if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENGINES, id)) {
    return ENGINES[id];
  }
  throw new Error(`Unknown game engine: ${String(id)}`);
}
