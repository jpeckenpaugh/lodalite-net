// AI module entry point. Pure, DOM-free, safe wrapper around the game engines.
//
// chooseMove(gameId, difficulty, state, seatIndex) always returns a legal move
// object taken directly from the game engine's legalMoves(state), or null when
// there is no move (finished/unknown). Internal failures fall back to a random
// legal move so the AI never throws for normal playing states.

import { ENGINES } from '../games/index.js';
import { canonicalKey, normalizeDifficulty, randomChoice } from './util.js';
import { chooseTicTacToeMove } from './tic-tac-toe.js';
import { chooseCheckersMove } from './checkers.js';
import { chooseChessMove } from './chess.js';
import { chooseGemMinerMove } from './gem-miner.js';
import { chooseXiangqiMove } from './xiangqi.js';
import { chooseSiziqiMove } from './siziqi.js';
import * as battleshipAI from './battleship.js';
import * as crazyEightsAI from './crazy-eights.js';
import * as liarsDiceAI from './liars-dice.js';
import * as heartsAI from './hearts.js';
import * as ginRummyAI from './gin-rummy.js';
import * as wordHuntAI from './word-hunt.js';
import * as dotsAndBoxesAI from './dots-and-boxes.js';
import * as backgammonAI from './backgammon.js';
import * as nineMensMorrisAI from './nine-mens-morris.js';
import * as reversiAI from './reversi.js';
import * as GomokuAI from './gomoku.js';
import * as MancalaAI from './mancala.js';
import * as MastermindAI from './mastermind.js';
import * as QuartoAI from './quarto.js';
import * as YachtAI from './yacht.js';
import * as SpadesAI from './spades.js';
import * as CribbageAI from './cribbage.js';
import * as DominoesAI from './dominoes.js';
import * as ChineseCheckersAI from './chinese-checkers.js';
import * as MahjongSolitaireAI from './mahjong-solitaire.js';
import * as PentagoAI from './pentago.js';
import * as SudokuAI from './sudoku.js';
import * as PegSolitaireAI from './peg-solitaire.js';
import * as SetAI from './set.js';
import * as QuoridorAI from './quoridor.js';
import * as GoAI from './go.js';
import * as LudoAI from './ludo.js';
import * as WordDuelAI from './word-duel.js';
import * as CoupAI from './coup.js';
import * as HiveAI from './hive.js';
import * as hexAI from './hex.js';
import * as onitamaAI from './onitama.js';
import * as abaloneAI from './abalone.js';
import * as blokusAI from './blokus.js';
import * as tsuroAI from './tsuro.js';
import * as LoveLetterAI from './love-letter.js';
import * as skullAI from './skull.js';
import * as farkleAI from './farkle.js';
import * as freecellAI from './freecell.js';
import * as Game2048AI from './2048.js';
import * as kenkenAI from './kenken.js';
import * as SpellingBeeAI from './spelling-bee.js';

const PLUGIN_AI = {
  'reversi': reversiAI.chooseMove || reversiAI.default,
  'nine-mens-morris': nineMensMorrisAI.chooseMove || nineMensMorrisAI.default,
  'backgammon': backgammonAI.chooseMove || backgammonAI.default,
  'dots-and-boxes': dotsAndBoxesAI.chooseMove || dotsAndBoxesAI.default,
  'word-hunt': wordHuntAI.chooseMove || wordHuntAI.default,
  'gin-rummy': ginRummyAI.chooseMove || ginRummyAI.default,
  'battleship': battleshipAI.chooseMove || battleshipAI.default,
  'crazy-eights': crazyEightsAI.chooseMove || crazyEightsAI.default,
  'liars-dice': liarsDiceAI.chooseMove || liarsDiceAI.default,
  hearts: heartsAI.chooseMove || heartsAI.default,
  'gomoku': GomokuAI.chooseMove || GomokuAI.default,
  'mancala': MancalaAI.chooseMove || MancalaAI.default,
  'mastermind': MastermindAI.chooseMove || MastermindAI.default,
  'quarto': QuartoAI.chooseMove || QuartoAI.default,
  'yacht': YachtAI.chooseMove || YachtAI.default,
  'spades': SpadesAI.chooseMove || SpadesAI.default,
  'cribbage': CribbageAI.chooseMove || CribbageAI.default,
  'dominoes': DominoesAI.chooseMove || DominoesAI.default,
  'chinese-checkers': ChineseCheckersAI.chooseMove || ChineseCheckersAI.default,
  'mahjong-solitaire': MahjongSolitaireAI.chooseMove || MahjongSolitaireAI.default,
  'pentago': PentagoAI.chooseMove || PentagoAI.default,
  'sudoku': SudokuAI.chooseMove || SudokuAI.default,
  'peg-solitaire': PegSolitaireAI.chooseMove || PegSolitaireAI.default,
  'set': SetAI.chooseMove || SetAI.default,
  'quoridor': QuoridorAI.chooseMove || QuoridorAI.default,
  'go': GoAI.chooseMove || GoAI.default,
  'ludo': LudoAI.chooseMove || LudoAI.default,
  'word-duel': WordDuelAI.chooseMove || WordDuelAI.default,
  'coup': CoupAI.chooseMove || CoupAI.default,
  'hive': HiveAI.chooseMove || HiveAI.default,
  'hex': hexAI.chooseMove || hexAI.default,
  'onitama': onitamaAI.chooseMove || onitamaAI.default,
  'abalone': abaloneAI.chooseMove || abaloneAI.default,
  'blokus': blokusAI.chooseMove || blokusAI.default,
  'tsuro': tsuroAI.chooseMove || tsuroAI.default,
  'love-letter': LoveLetterAI.chooseMove || LoveLetterAI.default,
  'skull': skullAI.chooseMove || skullAI.default,
  'farkle': farkleAI.chooseMove || farkleAI.default,
  'freecell': freecellAI.chooseMove || freecellAI.default,
  '2048': Game2048AI.chooseMove || Game2048AI.default,
  'kenken': kenkenAI.chooseMove || kenkenAI.default,
  'spelling-bee': SpellingBeeAI.chooseMove || SpellingBeeAI.default
};

function safeLegalMoves(engine, state) {
  try {
    const moves = engine.legalMoves(state);
    return Array.isArray(moves) ? moves : [];
  } catch {
    return [];
  }
}

export function chooseMove(gameId, difficulty, state, seatIndex) {
  let engine = null;
  try {
    if (typeof gameId === 'string' && Object.prototype.hasOwnProperty.call(ENGINES, gameId)) {
      engine = ENGINES[gameId];
    }
  } catch {
    engine = null;
  }
  if (!engine || !state || typeof state !== 'object') return null;

  const legal = safeLegalMoves(engine, state);
  if (legal.length === 0) return null;

  const turn = state.turn;
  const seat =
    Number.isInteger(seatIndex) && seatIndex >= 0 && seatIndex <= 5 ? seatIndex : turn;
  if (seat !== turn) return null;

  const level = normalizeDifficulty(difficulty);
  let chosen = null;
  try {
    if (gameId === 'tic-tac-toe') {
      chosen = chooseTicTacToeMove(state, level, seat, legal);
    } else if (gameId === 'checkers') {
      chosen = chooseCheckersMove(state, level, seat, legal);
    } else if (gameId === 'chess') {
      chosen = chooseChessMove(state, level, seat, legal);
    } else if (gameId === 'gem-miner') {
      chosen = chooseGemMinerMove(state, level, seat, legal);
    } else if (gameId === 'xiangqi') {
      chosen = chooseXiangqiMove(engine, state, level, seat, legal);
    } else if (gameId === 'siziqi') {
      chosen = chooseSiziqiMove(engine, state, level, seat, legal);
    } else if (PLUGIN_AI[gameId]) {
      chosen = PLUGIN_AI[gameId](engine, state, level, seat, legal);
    } else {
      chosen = null;
    }
  } catch {
    chosen = null;
  }

  // Validate against the engine's own legal move objects. Prefer exact/stable
  // JSON equality and return the engine's object (important for promotions).
  if (chosen) {
    try {
      const chosenKey = canonicalKey(chosen);
      const match = legal.find((move) => {
        if (move === chosen) return true;
        try {
          return canonicalKey(move) === chosenKey;
        } catch {
          return false;
        }
      });
      if (match) return match;
    } catch {
      // Fall through to random legal fallback.
    }
  }

  return randomChoice(legal);
}

export default chooseMove;
