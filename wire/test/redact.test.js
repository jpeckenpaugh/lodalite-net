import { test } from 'node:test';
import assert from 'node:assert/strict';

import { redactGameState, redactTableState } from '../src/redact.js';
import { mastermind } from '../../js/games/mastermind.js';
import { coup } from '../../js/games/coup.js';
import { liarsDice } from '../../js/games/liars-dice.js';
import { wordDuel } from '../../js/games/word-duel.js';
import { ginRummy } from '../../js/games/gin-rummy.js';
import { cribbage } from '../../js/games/cribbage.js';
import { dominoes } from '../../js/games/dominoes.js';
import { battleship } from '../../js/games/battleship.js';
import { gemMiner } from '../../js/games/gem-miner.js';
import { solitaire } from '../../js/games/solitaire.js';
import { sudoku } from '../../js/games/sudoku.js';
import { mahjongSolitaire } from '../../js/games/mahjong-solitaire.js';
import { setGame } from '../../js/games/set.js';
import { hearts } from '../../js/games/hearts.js';
import { spades } from '../../js/games/spades.js';
import { crazyEights } from '../../js/games/crazy-eights.js';
import { loveLetter } from '../../js/games/love-letter.js';
import { skull } from '../../js/games/skull.js';
import { tsuro } from '../../js/games/tsuro.js';
import { kenken } from '../../js/games/kenken.js';
import { spellingBee } from '../../js/games/spelling-bee.js';
import { farkle } from '../../js/games/farkle.js';
import { game2048 } from '../../js/games/2048.js';
import { freecell } from '../../js/games/freecell.js';
import { blokus } from '../../js/games/blokus.js';
import { hex } from '../../js/games/hex.js';
import { onitama } from '../../js/games/onitama.js';
import { abalone } from '../../js/games/abalone.js';

const hostViewer = { seat: 0, spectator: false, isHost: true };
const guestViewer = { seat: 1, spectator: false, isHost: false };
const spectatorViewer = { seat: null, spectator: true, isHost: false };

function host(game, state) {
  return redactTableState(game, state, hostViewer);
}
function guest(game, state) {
  return redactTableState(game, state, guestViewer);
}
function spectator(game, state) {
  return redactGameState(game, state, spectatorViewer);
}

function assertHiddenCards(actual, original, label) {
  assert.equal(actual.length, original.length, `${label} length`);
  for (const card of actual) assert.equal(card, null, `${label} value`);
}

function assertNoRandomness(state, label) {
  assert.equal('seed' in state, false, `${label} seed stripped`);
  assert.equal('seedBase' in state, false, `${label} seedBase stripped`);
  assert.equal('rngState' in state, false, `${label} rngState stripped`);
}

test('mastermind hides secret from guest and spectator; host keeps full state', () => {
  const state = mastermind.createState(1, { seed: 101, secret: [1, 2, 3, 4] });
  assert.deepEqual(host('mastermind', state), state);
  for (const view of [guest('mastermind', state), spectator('mastermind', state)]) {
    assert.equal('secret' in view, false);
    assert.equal(JSON.stringify(view).includes('"secret"'), false);
    assert.deepEqual(view.guesses, state.guesses);
    assertNoRandomness(view, 'mastermind');
  }
});

test('coup hides other hands, deck order, and foreign exchange cards', () => {
  const state = coup.createState(1, { seed: 202 });
  const withExchange = {
    ...state,
    phase: 'exchange',
    exchange: { seat: 0, cards: ['Duke', 'Captain', 'Assassin'], keepCount: 2 }
  };
  const hostView = host('coup', withExchange);
  assert.deepEqual(hostView.hands, state.hands);
  assert.deepEqual(hostView.exchange.cards, ['Duke', 'Captain', 'Assassin']);

  const guestView = guest('coup', withExchange);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(guestView.hands[seat], state.hands[seat], `coup guest hand ${seat}`);
  }
  assertHiddenCards(guestView.deck, state.deck, 'coup guest deck');
  assertHiddenCards(guestView.exchange.cards, ['Duke', 'Captain', 'Assassin'], 'coup exchange');
  assertNoRandomness(guestView, 'coup guest');

  const specView = spectator('coup', withExchange);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(specView.hands[seat], state.hands[seat], `coup spectator hand ${seat}`);
  }
  assertHiddenCards(specView.deck, state.deck, 'coup spectator deck');
  assertHiddenCards(specView.exchange.cards, ['Duke', 'Captain', 'Assassin'], 'coup exchange');
  assert.deepEqual(specView.revealed, state.revealed);
  assert.deepEqual(specView.discard, state.discard);
});

test("liar's dice hides other hands and future seeds while preserving public reveal", () => {
  const state = liarsDice.createState(1, { seed: 303 });
  const withReveal = {
    ...state,
    lastRound: {
      round: 1,
      bid: { seat: 0, quantity: 3, face: 4 },
      actual: 3,
      bidderWon: true,
      dice: state.hands.map((hand) => hand.slice()),
      active: [true, true, true, true],
      diceCounts: state.hands.map((hand) => hand.length)
    }
  };
  assert.deepEqual(host('liars-dice', withReveal).hands, state.hands);

  const guestView = guest('liars-dice', withReveal);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(guestView.hands[seat], state.hands[seat], `liars guest hand ${seat}`);
  }
  assertNoRandomness(guestView, 'liars guest');

  const specView = spectator('liars-dice', withReveal);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(specView.hands[seat], state.hands[seat], `liars spectator hand ${seat}`);
  }
  assert.deepEqual(specView.lastRound.dice, state.hands);
  assertNoRandomness(specView, 'liars spectator');
});

test('word duel keeps own rack and hides other rack/bag order', () => {
  const state = wordDuel.createState(1, { seed: 404 });
  const original = JSON.parse(JSON.stringify(state));
  assert.deepEqual(host('word-duel', state).racks, state.racks);

  const guestView = guest('word-duel', state);
  assert.deepEqual(guestView.racks[1], state.racks[1]);
  assert.equal(guestView.racks[0].length, state.racks[0].length);
  assert.equal(
    JSON.stringify(guestView.racks[0]) === JSON.stringify(state.racks[0]),
    false
  );
  assertHiddenCards(guestView.bag, state.bag, 'word duel guest bag');
  assertNoRandomness(guestView, 'word duel guest');

  const specView = spectator('word-duel', state);
  assert.equal(specView.racks[0].length, state.racks[0].length);
  assert.equal(specView.racks[1].length, state.racks[1].length);
  assertHiddenCards(specView.bag, state.bag, 'word duel spectator bag');
  assert.deepEqual(state, original);
});

test('gin rummy hides hands/stock order and stock-draw card from other viewers', () => {
  const state = ginRummy.createState(1, { seed: 505 });
  const withDraw = { ...state, lastMove: { type: 'drawStock', card: state.stock[0] } };
  assert.deepEqual(host('gin-rummy', withDraw).hands, state.hands);

  const guestView = guest('gin-rummy', withDraw);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  assertHiddenCards(guestView.hands[0], state.hands[0], 'gin guest opponent hand');
  assertHiddenCards(guestView.stock, state.stock, 'gin guest stock');
  assert.deepEqual(guestView.discard, state.discard);
  assert.equal('card' in guestView.lastMove, false);
  assertNoRandomness(guestView, 'gin guest');

  const specView = spectator('gin-rummy', withDraw);
  assertHiddenCards(specView.hands[0], state.hands[0], 'gin spectator hand 0');
  assertHiddenCards(specView.hands[1], state.hands[1], 'gin spectator hand 1');
  assertHiddenCards(specView.stock, state.stock, 'gin spectator stock');
  assert.equal('card' in specView.lastMove, false);
});

test('cribbage hides other hands, crib, deck order, and discard cards before show', () => {
  const state = cribbage.createState(1, { seed: 606 });
  const withDiscard = { ...state, lastMove: { type: 'discard', card: 'AS', seat: 0 } };
  assert.deepEqual(host('cribbage', withDiscard).hands, state.hands);

  const guestView = guest('cribbage', withDiscard);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  assertHiddenCards(guestView.hands[0], state.hands[0], 'crib guest opponent hand');
  assertHiddenCards(guestView.crib, state.crib, 'crib guest crib');
  assertHiddenCards(guestView.deck, state.deck, 'crib guest deck');
  assert.equal('card' in guestView.lastMove, false);
  assertNoRandomness(guestView, 'crib guest');

  const specView = spectator('cribbage', withDiscard);
  assertHiddenCards(specView.hands[0], state.hands[0], 'crib spectator hand 0');
  assertHiddenCards(specView.hands[1], state.hands[1], 'crib spectator hand 1');
  assertHiddenCards(specView.crib, state.crib, 'crib spectator crib');
  assertHiddenCards(specView.deck, state.deck, 'crib spectator deck');
  assert.equal('card' in specView.lastMove, false);
});

test('dominoes hides hands and boneyard while keeping the public chain', () => {
  const state = dominoes.createState(1, { seed: 707 });
  assert.deepEqual(host('dominoes', state).hands, state.hands);

  const guestView = guest('dominoes', state);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  assertHiddenCards(guestView.hands[0], state.hands[0], 'domino guest opponent hand');
  assertHiddenCards(guestView.boneyard, state.boneyard, 'domino guest boneyard');
  assert.deepEqual(guestView.chain, state.chain);
  assertNoRandomness(guestView, 'domino guest');

  const specView = spectator('dominoes', state);
  assertHiddenCards(specView.hands[0], state.hands[0], 'domino spectator hand 0');
  assertHiddenCards(specView.hands[1], state.hands[1], 'domino spectator hand 1');
  assertHiddenCards(specView.boneyard, state.boneyard, 'domino spectator boneyard');
});

test('battleship shows own fleet to seat1 and hides ship cells from others', () => {
  const state = battleship.createState(1, { seed: 808 });
  assert.deepEqual(host('battleship', state).fleets, state.fleets);

  const guestView = guest('battleship', state);
  assert.deepEqual(guestView.fleets[1], state.fleets[1]);
  assert.ok(guestView.fleets[1].some((ship) => ship.cells.length > 0));
  assert.equal(guestView.fleets[0].length, state.fleets[0].length);
  for (const ship of guestView.fleets[0]) assert.deepEqual(ship.cells, []);
  assert.deepEqual(guestView.shots, state.shots);
  assertNoRandomness(guestView, 'battleship guest');

  const specView = spectator('battleship', state);
  for (const fleet of specView.fleets) {
    for (const ship of fleet) assert.deepEqual(ship.cells, []);
  }
  assert.deepEqual(specView.shots, state.shots);
});

test('gem miner exposes only revealed public cells without seed', () => {
  const state = gemMiner.applyMove(
    gemMiner.createState(1, { seed: 909, mode: 'duel' }),
    { type: 'reveal', index: 0 },
    0
  );
  const original = JSON.parse(JSON.stringify(state));
  assert.equal(host('gem-miner', state).seed, state.seed);
  assert.ok(host('gem-miner', state).board.some((cell) => cell.mine === true));

  const specView = spectator('gem-miner', state);
  assert.equal('seed' in specView, false);
  for (let i = 0; i < state.board.length; i += 1) {
    assert.equal(specView.board[i].mine, false);
    assert.equal(specView.board[i].revealed, state.board[i].revealed);
    assert.equal(specView.board[i].flagged, state.board[i].flagged);
    assert.equal(
      specView.board[i].adjacent,
      state.board[i].revealed ? state.board[i].adjacent : 0
    );
  }
  assert.deepEqual(guest('gem-miner', state), specView);
  assert.deepEqual(state, original);
});

test('solitaire hides stock order and face-down tableau card ids', () => {
  const state = solitaire.createState(1, { seed: 1010 });
  assert.deepEqual(host('solitaire', state).stock, state.stock);
  const specView = spectator('solitaire', state);
  assertHiddenCards(specView.stock, state.stock, 'solitaire stock');
  assert.deepEqual(specView.waste, state.waste);
  assert.deepEqual(specView.foundations, state.foundations);
  for (let p = 0; p < state.tableau.length; p += 1) {
    assert.equal(specView.tableau[p].length, state.tableau[p].length);
    for (let i = 0; i < state.tableau[p].length; i += 1) {
      const src = state.tableau[p][i];
      const dst = specView.tableau[p][i];
      assert.equal(dst.faceUp, src.faceUp);
      if (src.faceUp) assert.equal(dst.id, src.id);
      else assert.equal(dst.id, null);
    }
  }
});

test('sudoku and mahjong-solitaire hide solutions and seeds', () => {
  const sudo = sudoku.createState(1, { seed: 1111 });
  assert.deepEqual(host('sudoku', sudo).solution, sudo.solution);
  const sudoSpec = spectator('sudoku', sudo);
  assert.equal('solution' in sudoSpec, false);
  assert.equal(JSON.stringify(sudoSpec).includes('"solution"'), false);
  assert.deepEqual(sudoSpec.board, sudo.board);
  assert.deepEqual(sudoSpec.givens, sudo.givens);
  assertNoRandomness(sudoSpec, 'sudoku spectator');

  const mahjong = mahjongSolitaire.createState(1, { seed: 1212 });
  assert.deepEqual(host('mahjong-solitaire', mahjong).solution, mahjong.solution);
  const mahjongSpec = spectator('mahjong-solitaire', mahjong);
  assert.equal('solution' in mahjongSpec, false);
  assert.deepEqual(mahjongSpec.tiles, mahjong.tiles);
  assertNoRandomness(mahjongSpec, 'mahjong spectator');
  assert.deepEqual(guest('mahjong-solitaire', mahjong), mahjongSpec);
});

test('set hides deck order while keeping the public board', () => {
  const state = setGame.createState(1, { seed: 1313 });
  assert.deepEqual(host('set', state).deck, state.deck);
  const specView = spectator('set', state);
  assertHiddenCards(specView.deck, state.deck, 'set deck');
  assert.deepEqual(specView.board, state.board);
  assertNoRandomness(specView, 'set spectator');
  assert.deepEqual(guest('set', state), specView);
});

test('hearts hides other hands and pass selections', () => {
  const state = hearts.createState(1, { seed: 1414 });
  const withPasses = {
    ...state,
    passSelections: [
      ['AS', 'KH', 'QC'],
      ['2D', '3C', '4H'],
      ['5S', '6S', '7S'],
      []
    ]
  };
  assert.deepEqual(host('hearts', withPasses).hands, state.hands);

  const guestView = guest('hearts', withPasses);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(guestView.hands[seat], state.hands[seat], `hearts guest hand ${seat}`);
  }
  assert.deepEqual(guestView.passSelections[1], withPasses.passSelections[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(
      guestView.passSelections[seat],
      withPasses.passSelections[seat],
      `hearts guest pass ${seat}`
    );
  }
  assertNoRandomness(guestView, 'hearts guest');

  const specView = spectator('hearts', withPasses);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(specView.hands[seat], state.hands[seat], `hearts spectator hand ${seat}`);
    assertHiddenCards(
      specView.passSelections[seat],
      withPasses.passSelections[seat],
      `hearts spectator pass ${seat}`
    );
  }
});

test('spades and crazy eights hide other hands and hidden piles', () => {
  const spadeState = spades.createState(1, { seed: 1515 });
  assert.deepEqual(host('spades', spadeState).hands, spadeState.hands);
  const spadeGuest = guest('spades', spadeState);
  assert.deepEqual(spadeGuest.hands[1], spadeState.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(spadeGuest.hands[seat], spadeState.hands[seat], `spades guest hand ${seat}`);
  }
  assertNoRandomness(spadeGuest, 'spades guest');

  const c8State = crazyEights.createState(1, { seed: 1616 });
  const c8Draw = {
    ...c8State,
    lastAction: { type: 'draw', seat: 0, card: c8State.drawPile[c8State.drawPile.length - 1] }
  };
  assert.deepEqual(host('crazy-eights', c8Draw).hands, c8State.hands);
  const c8Guest = guest('crazy-eights', c8Draw);
  assert.deepEqual(c8Guest.hands[1], c8State.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(c8Guest.hands[seat], c8State.hands[seat], `c8 guest hand ${seat}`);
  }
  assertHiddenCards(c8Guest.drawPile, c8State.drawPile, 'c8 guest draw pile');
  assert.deepEqual(c8Guest.discardPile, c8State.discardPile);
  assert.equal('card' in c8Guest.lastAction, false);
  assertNoRandomness(c8Guest, 'c8 guest');

  const c8Spec = spectator('crazy-eights', c8Draw);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(c8Spec.hands[seat], c8State.hands[seat], `c8 spectator hand ${seat}`);
  }
  assertHiddenCards(c8Spec.drawPile, c8State.drawPile, 'c8 spectator draw pile');
  assert.equal('card' in c8Spec.lastAction, false);
});

test('public games keep board state and strip future randomness for non-hosts', () => {
  const state = { game: 'chess', board: [1, 2, 3], seed: 42, rngState: 99 };
  assert.deepEqual(host('chess', state), state);
  const spec = spectator('chess', state);
  assert.deepEqual(spec.board, state.board);
  assertNoRandomness(spec, 'chess spectator');
});


test('love letter hides other hands, deck, removed card, and foreign peeks', () => {
  const base = loveLetter.createState(1, { seed: 1717 });
  const state = {
    ...base,
    peeks: [
      { seat: 0, target: 1, card: base.hands[1][0], round: 1, move: 1, discardCount: 0 },
      { seat: 1, target: 2, card: base.hands[2][0], round: 1, move: 2, discardCount: 0 }
    ],
    history: [
      { move: 1, round: 1, seat: 0, card: 'guard', target: 1, guess: 'priest' }
    ],
    roundHistory: [{ round: 1, winner: 2, reason: 'deck' }]
  };
  const original = JSON.parse(JSON.stringify(state));

  const hostView = host('love-letter', state);
  assert.deepEqual(hostView.hands, state.hands);
  assert.equal(hostView.removed, state.removed);
  assert.deepEqual(hostView.deck, state.deck);
  assert.deepEqual(hostView.peeks, state.peeks);

  const guestView = guest('love-letter', state);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(guestView.hands[seat], state.hands[seat], `love guest hand ${seat}`);
  }
  assert.equal(guestView.removed, null);
  assertHiddenCards(guestView.deck, state.deck, 'love guest deck');
  assert.deepEqual(guestView.peeks, [state.peeks[1]]);
  assert.deepEqual(guestView.discard, state.discard);
  assert.deepEqual(guestView.tokens, state.tokens);
  assert.deepEqual(guestView.history, state.history);
  assert.deepEqual(guestView.roundHistory, state.roundHistory);
  assertNoRandomness(guestView, 'love guest');

  const specView = spectator('love-letter', state);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(specView.hands[seat], state.hands[seat], `love spectator hand ${seat}`);
  }
  assert.equal(specView.removed, null);
  assertHiddenCards(specView.deck, state.deck, 'love spectator deck');
  assert.deepEqual(specView.peeks, []);
  assert.deepEqual(specView.discard, state.discard);
  assert.deepEqual(specView.tokens, state.tokens);
  assert.deepEqual(specView.history, state.history);
  assert.deepEqual(specView.roundHistory, state.roundHistory);
  assertNoRandomness(specView, 'love spectator');
  assert.deepEqual(state, original);
});

test('skull hides non-owner hands/stacks while keeping public reveals and scores', () => {
  const base = skull.createState(1, { seed: 1818 });
  const state = {
    ...base,
    hands: [base.hands[0].slice(), base.hands[1].slice(), base.hands[2].slice(), base.hands[3].slice()],
    stacks: [['skull'], ['rose'], [], ['rose']],
    revealed: [[], ['skull'], [], []],
    revealOrder: [{ seat: 1, face: 'skull' }],
    reveal: { challenger: 1, bid: 2, stage: 'target', target: 0, roses: 1 },
    bids: [{ seat: 0, amount: 2 }],
    currentBid: { seat: 0, amount: 2 },
    roundResult: {
      type: 'skull-loss',
      scorer: null,
      bid: 2,
      challenger: 1,
      roses: 1,
      loserSeat: 1,
      skullSeat: 1,
      cause: 'own-skull',
      revealed: [{ seat: 1, face: 'skull' }]
    },
    lastRound: {
      type: 'skull-loss',
      revealed: [{ seat: 1, face: 'skull' }]
    }
  };
  const original = JSON.parse(JSON.stringify(state));

  const hostView = host('skull', state);
  assert.deepEqual(hostView.hands, state.hands);
  assert.deepEqual(hostView.stacks, state.stacks);

  const guestView = guest('skull', state);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  assert.deepEqual(guestView.stacks[1], state.stacks[1]);
  for (const seat of [0, 2, 3]) {
    assertHiddenCards(guestView.hands[seat], state.hands[seat], `skull guest hand ${seat}`);
    assertHiddenCards(guestView.stacks[seat], state.stacks[seat], `skull guest stack ${seat}`);
  }
  assert.deepEqual(guestView.revealed, state.revealed);
  assert.deepEqual(guestView.revealOrder, state.revealOrder);
  assert.deepEqual(guestView.reveal, state.reveal);
  assert.deepEqual(guestView.bids, state.bids);
  assert.deepEqual(guestView.currentBid, state.currentBid);
  assert.deepEqual(guestView.roundResult, state.roundResult);
  assert.deepEqual(guestView.lastRound, state.lastRound);
  assert.deepEqual(guestView.scores, state.scores);
  assertNoRandomness(guestView, 'skull guest');

  const specView = spectator('skull', state);
  for (let seat = 0; seat < 4; seat += 1) {
    assertHiddenCards(specView.hands[seat], state.hands[seat], `skull spectator hand ${seat}`);
    assertHiddenCards(specView.stacks[seat], state.stacks[seat], `skull spectator stack ${seat}`);
  }
  assert.deepEqual(specView.revealed, state.revealed);
  assert.deepEqual(specView.revealOrder, state.revealOrder);
  assert.deepEqual(specView.bids, state.bids);
  assert.deepEqual(specView.currentBid, state.currentBid);
  assert.deepEqual(specView.roundResult, state.roundResult);
  assert.deepEqual(specView.lastRound, state.lastRound);
  assert.deepEqual(specView.scores, state.scores);
  assertNoRandomness(specView, 'skull spectator');
  assert.deepEqual(state, original);
});

test('tsuro keeps own hand and public board while hiding other hand/deck', () => {
  const state = tsuro.createState(1, { seed: 1919 });
  const original = JSON.parse(JSON.stringify(state));

  assert.deepEqual(host('tsuro', state).hands, state.hands);
  const guestView = guest('tsuro', state);
  assert.deepEqual(guestView.hands[1], state.hands[1]);
  assertHiddenCards(guestView.hands[0], state.hands[0], 'tsuro guest opponent hand');
  assertHiddenCards(guestView.deck, state.deck, 'tsuro guest deck');
  assert.deepEqual(guestView.board, state.board);
  assert.deepEqual(guestView.pawns, state.pawns);
  assertNoRandomness(guestView, 'tsuro guest');

  const specView = spectator('tsuro', state);
  assertHiddenCards(specView.hands[0], state.hands[0], 'tsuro spectator hand 0');
  assertHiddenCards(specView.hands[1], state.hands[1], 'tsuro spectator hand 1');
  assertHiddenCards(specView.deck, state.deck, 'tsuro spectator deck');
  assert.deepEqual(specView.board, state.board);
  assert.deepEqual(specView.pawns, state.pawns);
  assertNoRandomness(specView, 'tsuro spectator');
  assert.deepEqual(state, original);
});

test('kenken hides solution while keeping public board, cages, size, and difficulty', () => {
  const state = kenken.createState(1, { seed: 2020, difficulty: 'easy' });
  assert.deepEqual(host('kenken', state).solution, state.solution);

  for (const [label, view] of [
    ['guest', guest('kenken', state)],
    ['spectator', spectator('kenken', state)]
  ]) {
    assert.equal('solution' in view, false, `${label} has no solution key`);
    assert.equal(JSON.stringify(view).includes('"solution"'), false, `${label} no solution text`);
    assert.deepEqual(view.board, state.board);
    assert.deepEqual(view.cages, state.cages);
    assert.equal(view.size, state.size);
    assert.equal(view.difficulty, state.difficulty);
    assertNoRandomness(view, `kenken ${label}`);
  }
});

test('spelling bee strips answer/word-list fields and seeds while keeping public state', () => {
  const base = spellingBee.createState(1, { seed: 2121 });
  const state = {
    ...base,
    answers: ['STONE'],
    words: ['STONE', 'STORE'],
    validWords: ['STONE'],
    wordList: ['STONE'],
    dictionary: ['STONE']
  };
  const hostView = host('spelling-bee', state);
  assert.deepEqual(hostView.answers, ['STONE']);
  assert.deepEqual(hostView.words, ['STONE', 'STORE']);

  for (const [label, view] of [
    ['guest', guest('spelling-bee', state)],
    ['spectator', spectator('spelling-bee', state)]
  ]) {
    for (const key of ['answers', 'words', 'validWords', 'wordList', 'dictionary']) {
      assert.equal(key in view, false, `${label} strips ${key}`);
    }
    assert.deepEqual(view.letters, state.letters);
    assert.equal(view.center, state.center);
    assert.deepEqual(view.found, state.found);
    assert.equal(view.possibleCount, state.possibleCount);
    assert.equal(view.maxScore, state.maxScore);
    assert.equal(view.score, state.score);
    assert.equal(view.rank, state.rank);
    assert.equal(view.progress, state.progress);
    assertNoRandomness(view, `spelling-bee ${label}`);
  }
});

test('new public games keep public state and strip future randomness for non-hosts', () => {
  const cases = [
    ['farkle', farkle.createState(1, { seed: 2323 })],
    ['2048', game2048.createState(1, { seed: 2424 })],
    ['freecell', freecell.createState(1, { seed: 2525 })],
    ['blokus', blokus.createState(1, {})],
    ['hex', hex.createState(1, {})],
    ['onitama', onitama.createState(1, { seed: 2626 })],
    ['abalone', abalone.createState(1, {})]
  ];
  for (const [game, state] of cases) {
    assert.deepEqual(host(game, state), state, `${game} host full state`);
    const expected = JSON.parse(JSON.stringify(state));
    delete expected.seed;
    delete expected.seedBase;
    delete expected.rngState;
    const spec = spectator(game, state);
    assert.deepEqual(spec, expected, `${game} spectator public projection`);
    assertNoRandomness(spec, `${game} spectator`);
    const guestView = guest(game, state);
    assert.deepEqual(guestView, expected, `${game} guest public projection`);
    assertNoRandomness(guestView, `${game} guest`);
  }
});
