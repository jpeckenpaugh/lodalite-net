// Registry of pure game engines. Host UI imports getEngine or ENGINES.
import { ticTacToe } from './tic-tac-toe.js';
import { checkers } from './checkers.js';
import { chess } from './chess.js';
import { gemMiner } from './gem-miner.js';
import { xiangqi } from './xiangqi.js';
import { siziqi } from './siziqi.js';
import { solitaire } from './solitaire.js';

export { ticTacToe, checkers, chess, gemMiner, xiangqi, siziqi, solitaire };

export const ENGINES = {
  'tic-tac-toe': ticTacToe,
  checkers,
  chess,
  'gem-miner': gemMiner,
  xiangqi,
  siziqi,
  solitaire
};

export function getEngine(id) {
  if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENGINES, id)) {
    return ENGINES[id];
  }
  throw new Error(`Unknown game engine: ${String(id)}`);
}
