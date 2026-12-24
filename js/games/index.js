// Registry of pure game engines. Host UI imports getEngine or ENGINES.
import { ticTacToe } from './tic-tac-toe.js';
import { checkers } from './checkers.js';

export { ticTacToe, checkers };

export const ENGINES = {
  'tic-tac-toe': ticTacToe,
  checkers
};

export function getEngine(id) {
  if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENGINES, id)) {
    return ENGINES[id];
  }
  throw new Error(`Unknown game engine: ${String(id)}`);
}
