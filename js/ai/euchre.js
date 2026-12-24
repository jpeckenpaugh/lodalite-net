// Euchre AI. Pure and DOM-free: consumes the AI seat's redacted view and
// returns one of that view's legal actions (never throws, null if none).
//
// Difficulty tiers:
//  - easy:    loose/random bidding, random-ish discards/play with weak heuristics.
//  - regular: sensible hand evaluation, cheapest winning card, partner awareness,
//             maker leads trump, avoids throwing trump/bowers/aces.
//  - pro:     tighter suit evaluation, opponent/upcard awareness, tracks played
//             cards/trump, leads boss cards, feeds a partner maker, ducks low
//             trumps when an opponent behind may overtrump.

const SUITS = ['S', 'H', 'D', 'C'];
const RANK_VALUE = { 9: 0, 10: 1, J: 2, Q: 3, K: 4, A: 5 };
const SAME_COLOR_OTHER = { S: 'C', C: 'S', H: 'D', D: 'H' };

function cardSuit(card) {
  return typeof card === 'string' && card.length >= 2 ? card[0] : null;
}

function cardRank(card) {
  return typeof card === 'string' && card.length >= 2 ? card.slice(1) : null;
}

function isWellFormedCard(card) {
  const suit = cardSuit(card);
  const rank = cardRank(card);
  return Boolean(suit && Object.prototype.hasOwnProperty.call(SAME_COLOR_OTHER, suit) &&
    rank && Object.prototype.hasOwnProperty.call(RANK_VALUE, rank));
}

function isTrump(card, trump) {
  if (!trump || typeof trump !== 'string') return false;
  const suit = cardSuit(card);
  const rank = cardRank(card);
  if (!suit) return false;
  if (suit === trump) return true;
  return rank === 'J' && suit === SAME_COLOR_OTHER[trump];
}

function isRightBower(card, trump) {
  return Boolean(trump) && cardSuit(card) === trump && cardRank(card) === 'J';
}

function isLeftBower(card, trump) {
  return Boolean(trump) && cardRank(card) === 'J' && cardSuit(card) === SAME_COLOR_OTHER[trump];
}

function effectiveSuit(card, trump) {
  return isTrump(card, trump) ? trump : cardSuit(card);
}

function rankStrength(card) {
  const value = RANK_VALUE[cardRank(card)];
  return value === undefined ? -1 : value;
}

// Relative strength of trump cards (right bower highest, then left, A..9).
function trumpStrength(card, trump) {
  if (isRightBower(card, trump)) return 100;
  if (isLeftBower(card, trump)) return 90;
  const rank = cardRank(card);
  if (rank === 'A') return 85;
  if (rank === 'K') return 80;
  if (rank === 'Q') return 75;
  if (rank === '10') return 70;
  if (rank === '9') return 65;
  // Trump J is the right bower (handled above); any other J here is malformed.
  return 60;
}

function cardBeats(candidate, incumbent, ledSuit, trump) {
  if (!isWellFormedCard(candidate) || !isWellFormedCard(incumbent)) return false;
  const candidateTrump = isTrump(candidate, trump);
  const incumbentTrump = isTrump(incumbent, trump);
  if (candidateTrump && !incumbentTrump) return true;
  if (!candidateTrump && incumbentTrump) return false;
  if (candidateTrump) {
    return trumpStrength(candidate, trump) > trumpStrength(incumbent, trump);
  }
  const candidateSuit = effectiveSuit(candidate, trump);
  const incumbentSuit = effectiveSuit(incumbent, trump);
  if (candidateSuit !== ledSuit) return false;
  if (incumbentSuit !== ledSuit) return true;
  return rankStrength(candidate) > rankStrength(incumbent);
}

function trickWinner(plays, trump) {
  let winner = plays[0];
  if (plays.length === 0) return { winner: null, ledSuit: null };
  const ledSuit = effectiveSuit(plays[0].card, trump);
  for (let i = 1; i < plays.length; i += 1) {
    if (cardBeats(plays[i].card, winner.card, ledSuit, trump)) winner = plays[i];
  }
  return { winner, ledSuit };
}

// Cost of spending a card to win a trick (lower wins more cheaply).
function playCost(card, trump) {
  if (isTrump(card, trump)) return 100 + trumpStrength(card, trump);
  return rankStrength(card);
}

// Cost of throwing a card away (lower is more disposable). Trump is always
// much more expensive to give up than a non-trump card.
function throwScore(card, trump) {
  if (isTrump(card, trump)) return 100 + trumpStrength(card, trump);
  const rank = rankStrength(card);
  if (rank < 0) return 0;
  return rank * 2 + (rank === 5 ? 4 : 0);
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const index = Math.floor(Math.random() * list.length);
  return list[index >= 0 && index < list.length ? index : 0];
}

function nonAlone(legal) {
  if (!Array.isArray(legal)) return [];
  const base = legal.filter((action) => action && typeof action === 'object' && action.alone !== true);
  if (base.length > 0) return base;
  return legal.filter((action) => action && typeof action === 'object');
}

function minBy(list, scoreFn) {
  if (!Array.isArray(list) || list.length === 0) return null;
  let bestScore = Infinity;
  let best = [];
  for (const item of list) {
    const score = scoreFn(item);
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = [item];
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      best.push(item);
    }
  }
  return pickRandom(best);
}

function maxBy(list, scoreFn) {
  return minBy(list, (item) => -scoreFn(item));
}

// ---------------------------------------------------------------------------
// Bidding
// ---------------------------------------------------------------------------

function evaluateTrump(hand, trump) {
  const result = { score: 0, trumpCount: 0, bowers: 0, offAces: 0 };
  if (!trump || !Array.isArray(hand)) return result;
  const nonTrumpCounts = { S: 0, H: 0, D: 0, C: 0 };
  for (const card of hand) {
    if (!isWellFormedCard(card)) continue;
    const suit = cardSuit(card);
    const rank = cardRank(card);
    if (isTrump(card, trump)) {
      result.trumpCount += 1;
      if (isRightBower(card, trump)) {
        result.bowers += 1;
        result.score += 4.8;
      } else if (isLeftBower(card, trump)) {
        result.bowers += 1;
        result.score += 4.3;
      } else if (rank === 'A') {
        result.score += 3.1;
      } else if (rank === 'K') {
        result.score += 2.4;
      } else if (rank === 'Q') {
        result.score += 1.6;
      } else if (rank === '10') {
        result.score += 1.0;
      } else {
        result.score += 0.7;
      }
    } else {
      nonTrumpCounts[suit] += 1;
      if (rank === 'A') {
        result.score += 1.9;
        result.offAces += 1;
      } else if (rank === 'K') {
        result.score += 0.75;
      } else if (rank === 'Q') {
        result.score += 0.35;
      } else if (rank === 'J') {
        result.score += 0.1;
      }
    }
  }
  for (const suit of SUITS) {
    if (suit === trump) continue;
    const len = nonTrumpCounts[suit];
    if (len === 0) result.score += 0.75;
    else if (len === 1) result.score += 0.4;
    else if (len === 2) result.score += 0.1;
  }
  if (result.bowers === 2) result.score += 0.8;
  if (result.trumpCount >= 4) result.score += 0.8;
  if (result.offAces >= 2) result.score += 0.5;
  return result;
}

function shouldGoAlone(evaluation, level) {
  const { trumpCount, bowers, score } = evaluation;
  if (trumpCount >= 5) {
    return level === 'easy' ? Math.random() < 0.6 : true;
  }
  if (trumpCount === 4 && bowers >= 1) {
    return level === 'easy' ? Math.random() < 0.4 : true;
  }
  if (trumpCount >= 3 && bowers === 2 && score >= 11.5) {
    return level === 'easy' ? Math.random() < 0.3 : true;
  }
  if (score >= 15) {
    return level === 'easy' ? Math.random() < 0.5 : true;
  }
  if (level === 'easy') return score >= 18 && Math.random() < 0.3;
  return false;
}

function findBaseAction(legal, type, suit) {
  const match = legal.find((action) => action && action.type === type &&
    (suit === undefined || action.suit === suit) && action.alone !== true);
  return match || null;
}

function findAloneAction(legal, type, suit) {
  const match = legal.find((action) => action && action.type === type &&
    (suit === undefined || action.suit === suit) && action.alone === true);
  return match || null;
}

function decideRound1(view, level, legal, orderUps, passes) {
  const hand = Array.isArray(view.hand) ? view.hand : [];
  const upCard = typeof view.upCard === 'string' && isWellFormedCard(view.upCard) ? view.upCard : null;
  const trump = upCard ? cardSuit(upCard) : null;
  if (!trump) {
    const passAction = pickRandom(passes);
    if (passAction) return passAction;
    return findBaseAction(legal, 'orderUp') || nonAlone(legal)[0] || legal[0];
  }

  const mySeat = Number.isInteger(view.youSeat) ? view.youSeat : view.turn;
  const dealer = Number.isInteger(view.dealer) ? view.dealer : null;
  const isDealer = dealer !== null && mySeat === dealer;
  const evalHand = isDealer ? hand.concat([upCard]) : hand;
  const evaluation = evaluateTrump(evalHand, trump);
  let score = evaluation.score;

  // Adjust for who receives the upcard if a non-dealer orders up.
  if (!isDealer && upCard && dealer !== null) {
    const dealerIsPartner = dealer === (mySeat + 2) % 4;
    const upIsBower = isRightBower(upCard, trump) || isLeftBower(upCard, trump);
    if (dealerIsPartner) {
      score += upIsBower ? 0.6 : 0.25;
    } else if (level === 'pro') {
      score -= upIsBower ? 1.4 : 0.25;
    } else if (level === 'regular') {
      score -= upIsBower ? 0.7 : 0.1;
    }
  }

  const baseOrder = findBaseAction(legal, 'orderUp');
  const aloneOrder = findAloneAction(legal, 'orderUp');
  const passAction = pickRandom(passes);

  if (level === 'easy') {
    // Easy makes loose, mostly random calls and passes too often.
    if (Math.random() < 0.14) {
      const pool = nonAlone(legal);
      if (pool.length > 0) return pickRandom(pool);
    }
    if (score >= 10.5 && baseOrder && Math.random() < 0.55) {
      if (aloneOrder && shouldGoAlone(evaluation, 'easy')) return aloneOrder;
      return baseOrder;
    }
    return passAction || baseOrder || nonAlone(legal)[0] || legal[0];
  }

  const threshold = level === 'pro'
    ? (isDealer ? 8.1 : 7.8)
    : (isDealer ? 8.6 : 8.3);

  if (score >= threshold && baseOrder) {
    if (aloneOrder && shouldGoAlone(evaluation, level)) return aloneOrder;
    return baseOrder;
  }
  if (!passAction) {
    if (aloneOrder && shouldGoAlone(evaluation, level)) return aloneOrder;
    return baseOrder || nonAlone(legal)[0] || legal[0];
  }
  return passAction;
}

function decideRound2(view, level, legal, nameTrumps, passes) {
  const hand = Array.isArray(view.hand) ? view.hand : [];
  const suits = [];
  for (const action of nameTrumps) {
    if (action && typeof action.suit === 'string' && !suits.includes(action.suit)) {
      suits.push(action.suit);
    }
  }
  const evaluated = suits.map((suit) => ({
    suit,
    evaluation: evaluateTrump(hand, suit),
    tie: Math.random()
  }));
  evaluated.sort((a, b) => (b.evaluation.score - a.evaluation.score) || (a.tie - b.tie));
  const best = evaluated[0] || null;
  const passAction = pickRandom(passes);
  if (!best) return passAction || pickRandom(nonAlone(legal)) || legal[0];

  const bestBase = findBaseAction(legal, 'nameTrump', best.suit) ||
    nameTrumps.find((action) => action && action.suit === best.suit) ||
    nonAlone(legal)[0] || legal[0];
  const bestAlone = findAloneAction(legal, 'nameTrump', best.suit);
  const forced = passes.length === 0;

  if (level === 'easy') {
    if (forced || !passAction) {
      if (bestAlone && shouldGoAlone(best.evaluation, 'easy')) return bestAlone;
      return bestBase;
    }
    if (Math.random() < 0.12) {
      const pool = nonAlone(legal);
      if (pool.length > 0) return pickRandom(pool);
    }
    if (best.evaluation.score >= 10 && Math.random() < 0.55) {
      if (bestAlone && shouldGoAlone(best.evaluation, 'easy')) return bestAlone;
      return bestBase;
    }
    return passAction;
  }

  if (forced) {
    if (bestAlone && shouldGoAlone(best.evaluation, level)) return bestAlone;
    return bestBase;
  }
  const threshold = level === 'pro' ? 7.3 : 7.8;
  if (best.evaluation.score >= threshold) {
    if (bestAlone && shouldGoAlone(best.evaluation, level)) return bestAlone;
    return bestBase;
  }
  return passAction || bestBase;
}

// ---------------------------------------------------------------------------
// Discard
// ---------------------------------------------------------------------------

function discardScore(card, trump) {
  if (isRightBower(card, trump)) return 200;
  if (isLeftBower(card, trump)) return 190;
  if (isTrump(card, trump)) return 90 + (trumpStrength(card, trump) - 65);
  const rank = cardRank(card);
  if (rank === 'A') return 85;
  if (rank === 'K') return 50;
  if (rank === 'Q') return 32;
  if (rank === 'J') return 22;
  if (rank === '10') return 16;
  return 12;
}

function chooseDiscard(view, level, legal) {
  const actions = legal.filter((action) => action && action.type === 'discard' && typeof action.card === 'string');
  if (actions.length === 0) return pickRandom(nonAlone(legal)) || legal[0];
  const trump = typeof view.trump === 'string' && SUITS.includes(view.trump) ? view.trump : null;

  if (level === 'easy' && Math.random() < 0.32) return pickRandom(actions);

  const hand = Array.isArray(view.hand) ? view.hand : actions.map((action) => action.card);
  const suitCounts = { S: 0, H: 0, D: 0, C: 0 };
  for (const card of hand) {
    const suit = cardSuit(card);
    if (suit && suitCounts[suit] !== undefined) suitCounts[suit] += 1;
  }

  return minBy(actions, (action) => {
    const card = action.card;
    if (!isWellFormedCard(card)) return Number.MAX_SAFE_INTEGER;
    let score = discardScore(card, trump);
    if (level === 'pro' && !isTrump(card, trump)) {
      const rank = cardRank(card);
      const count = suitCounts[cardSuit(card)] || 0;
      // Discarding a low singleton creates a void.
      if (count === 1 && rank !== 'A' && rank !== 'K') score -= 6;
    }
    return score;
  });
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

function getPlays(view) {
  const trick = view && view.trick && typeof view.trick === 'object' ? view.trick : null;
  const raw = trick && Array.isArray(trick.plays) ? trick.plays : [];
  const plays = [];
  for (const play of raw) {
    if (play && typeof play.card === 'string' && isWellFormedCard(play.card) && Number.isInteger(play.seat)) {
      plays.push({ seat: play.seat, card: play.card });
    }
  }
  let leader = trick && Number.isInteger(trick.leader) ? trick.leader : null;
  if (leader === null && plays.length > 0) leader = plays[0].seat;
  return { plays, leader };
}

function activeOrder(view, leader) {
  const sittingOut = (seat) => {
    if (Array.isArray(view.sittingOut)) return Boolean(view.sittingOut[seat]);
    if (view.alone && Number.isInteger(view.makerSeat)) return seat === (view.makerSeat + 2) % 4;
    return false;
  };
  if (!Number.isInteger(leader)) return [0, 1, 2, 3].filter((seat) => !sittingOut(seat));
  const order = [];
  for (let i = 0; i < 4; i += 1) {
    const seat = (leader + i) % 4;
    if (!sittingOut(seat)) order.push(seat);
  }
  return order;
}

function isBossNonTrump(card, trump, playedSet, handSet) {
  if (!isWellFormedCard(card) || isTrump(card, trump)) return false;
  const suit = cardSuit(card);
  const order = ['A', 'K', 'Q', 'J', '10', '9'];
  const index = order.indexOf(cardRank(card));
  if (index < 0) return false;
  const leftSuit = trump ? SAME_COLOR_OTHER[trump] : null;
  for (let i = 0; i < index; i += 1) {
    const rank = order[i];
    // The J of the left-bower suit is trump, not part of that off-suit.
    if (rank === 'J' && suit === leftSuit) continue;
    const other = suit + rank;
    if (!playedSet.has(other) && !handSet.has(other)) return false;
  }
  return true;
}

function chooseLead(actions, ctx, level) {
  const actorFor = (card) => actions.find((action) => action.card === card);
  const cards = actions.map((action) => action.card);
  const trump = ctx.trump;
  const trumpCards = cards.filter((card) => isTrump(card, trump));
  const nonTrumpCards = cards.filter((card) => !isTrump(card, trump));
  const isMakerMe = ctx.makerSeat !== null && ctx.makerSeat === ctx.mySeat;

  // Maker side draws trump when holding any.
  if (ctx.isMakerSide && trumpCards.length > 0) {
    const sorted = trumpCards.slice().sort((a, b) => trumpStrength(b, trump) - trumpStrength(a, trump));
    if (level === 'pro' && !isMakerMe && sorted.length > 1) {
      // Partner is the maker: lead a low trump so partner can win and draw.
      return actorFor(sorted[sorted.length - 1]);
    }
    return actorFor(sorted[0]);
  }

  if (level === 'pro') {
    const bosses = nonTrumpCards.filter((card) => isBossNonTrump(card, trump, ctx.playedSet, ctx.myHandSet));
    if (bosses.length > 0) {
      return actorFor(maxBy(bosses, (card) => rankStrength(card)));
    }
    if (nonTrumpCards.length > 0) {
      return minBy(nonTrumpCards.map(actorFor), (action) => throwScore(action.card, trump));
    }
    return actorFor(maxBy(cards, (card) => (isTrump(card, trump) ? trumpStrength(card, trump) : rankStrength(card))));
  }

  const aces = nonTrumpCards.filter((card) => cardRank(card) === 'A');
  if (aces.length > 0) return actorFor(pickRandom(aces));
  if (nonTrumpCards.length > 0) {
    return minBy(nonTrumpCards.map(actorFor), (action) => throwScore(action.card, trump));
  }
  return actorFor(maxBy(cards, (card) => (isTrump(card, trump) ? trumpStrength(card, trump) : rankStrength(card))));
}

function easyLead(actions, trump) {
  // Easy mostly leads at random; sometimes cashes an ace or a high card.
  if (Math.random() < 0.65) return pickRandom(actions);
  const aces = actions.filter((action) => !isTrump(action.card, trump) && cardRank(action.card) === 'A');
  if (aces.length > 0 && Math.random() < 0.6) return pickRandom(aces);
  return pickRandom(actions);
}

function choosePlay(view, level, legal) {
  const actions = legal.filter((action) => action && action.type === 'play' && typeof action.card === 'string');
  if (actions.length === 0) return pickRandom(nonAlone(legal)) || legal[0];

  const trump = typeof view.trump === 'string' && SUITS.includes(view.trump) ? view.trump : null;
  const mySeat = Number.isInteger(view.youSeat) ? view.youSeat : (Number.isInteger(view.turn) ? view.turn : null);
  const partner = mySeat === null ? null : (mySeat + 2) % 4;
  const makerSeat = Number.isInteger(view.makerSeat) ? view.makerSeat : null;
  const makerTeam = Number.isInteger(view.makerTeam) ? view.makerTeam : (makerSeat !== null ? makerSeat % 2 : null);
  const myTeam = mySeat === null ? null : mySeat % 2;
  const isMakerSide = makerTeam !== null && myTeam !== null && makerTeam === myTeam;

  const { plays, leader } = getPlays(view);
  const playedSet = new Set();
  if (Array.isArray(view.playedCards)) {
    for (const card of view.playedCards) {
      if (typeof card === 'string' && isWellFormedCard(card)) playedSet.add(card);
    }
  }
  for (const play of plays) playedSet.add(play.card);

  const hand = Array.isArray(view.hand) ? view.hand : actions.map((action) => action.card);
  const myHandSet = new Set(hand.filter((card) => typeof card === 'string'));
  const playedSeats = new Set(plays.map((play) => play.seat));
  const order = activeOrder(view, leader !== null ? leader : mySeat);
  const myPosition = mySeat === null ? -1 : order.indexOf(mySeat);
  const afterMe = myPosition >= 0 ? order.slice(myPosition + 1).filter((seat) => !playedSeats.has(seat)) : [];
  const afterMeOpponents = afterMe.filter(
    (seat) => seat !== partner && (myTeam === null || seat % 2 !== myTeam)
  ).length;

  const myTrumpCount = hand.reduce((count, card) => count + (isTrump(card, trump) ? 1 : 0), 0);
  const playedTrumps = [...playedSet].reduce((count, card) => count + (isTrump(card, trump) ? 1 : 0), 0);
  // A full deck has seven trumps: five trump-suit cards plus both bowers.
  const unseenTrump = trump ? Math.max(0, 7 - playedTrumps - myTrumpCount) : 0;

  const ctx = {
    trump,
    mySeat,
    partner,
    makerSeat,
    makerTeam,
    myTeam,
    isMakerSide,
    plays,
    playedSet,
    myHandSet,
    afterMeOpponents,
    unseenTrump,
    myTrumpCount
  };

  if (plays.length === 0) {
    if (level === 'easy') return easyLead(actions, trump);
    return chooseLead(actions, ctx, level);
  }

  const ledSuit = effectiveSuit(plays[0].card, trump);
  const { winner } = trickWinner(plays, trump);
  const partnerWinning = partner !== null && winner.seat === partner;

  if (level === 'easy') {
    if (Math.random() < 0.65) return pickRandom(actions);
    if (partnerWinning) {
      return minBy(actions, (action) => throwScore(action.card, trump));
    }
    const winners = actions.filter((action) => cardBeats(action.card, winner.card, ledSuit, trump));
    if (winners.length > 0) return pickRandom(winners);
    return minBy(actions, (action) => throwScore(action.card, trump));
  }

  if (partnerWinning) {
    // Duck: do not overtake partner when a legal card can stay underneath.
    const losers = actions.filter((action) => !cardBeats(action.card, winner.card, ledSuit, trump));
    const pool = losers.length > 0 ? losers : actions;
    return minBy(pool, (action) => throwScore(action.card, trump));
  }

  const winners = actions.filter((action) => cardBeats(action.card, winner.card, ledSuit, trump));
  if (winners.length > 0) {
    const cheapestWinner = minBy(winners, (action) => playCost(action.card, trump));
    if (level === 'pro' && isTrump(cheapestWinner.card, trump) &&
        trumpStrength(cheapestWinner.card, trump) < 78 &&
        afterMeOpponents > 0 && unseenTrump > 0) {
      // A low trump is vulnerable to an overtrump from a seat still to play.
      const cheapDiscards = actions.filter(
        (action) => !cardBeats(action.card, winner.card, ledSuit, trump) && !isTrump(action.card, trump)
      );
      if (cheapDiscards.length > 0) {
        const duck = minBy(cheapDiscards, (action) => throwScore(action.card, trump));
        if (duck && throwScore(duck.card, trump) <= 8) return duck;
      }
    }
    return cheapestWinner;
  }

  return minBy(actions, (action) => throwScore(action.card, trump));
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function decide(view, level, legal) {
  if (!view || typeof view !== 'object') return null;
  const hasDiscard = legal.some((action) => action && action.type === 'discard');
  if (hasDiscard) return chooseDiscard(view, level, legal);

  const hasPlay = legal.some((action) => action && action.type === 'play');
  if (hasPlay) return choosePlay(view, level, legal);

  const hasOrderUp = legal.some((action) => action && action.type === 'orderUp');
  const hasNameTrump = legal.some((action) => action && action.type === 'nameTrump');
  const hasPass = legal.some((action) => action && action.type === 'pass');

  if (hasOrderUp) {
    return decideRound1(
      view,
      level,
      legal,
      legal.filter((action) => action && action.type === 'orderUp'),
      legal.filter((action) => action && action.type === 'pass')
    );
  }
  if (hasNameTrump) {
    return decideRound2(
      view,
      level,
      legal,
      legal.filter((action) => action && action.type === 'nameTrump'),
      legal.filter((action) => action && action.type === 'pass')
    );
  }
  if (hasPass) return pickRandom(legal.filter((action) => action && action.type === 'pass'));
  return null;
}

export function chooseEuchreAction(view, difficulty) {
  let legal = [];
  try {
    legal = view && Array.isArray(view.legalActions) ? view.legalActions : [];
  } catch {
    legal = [];
  }
  if (!Array.isArray(legal) || legal.length === 0) return null;

  const level = difficulty === 'easy' || difficulty === 'regular' || difficulty === 'pro'
    ? difficulty
    : 'regular';

  try {
    const chosen = decide(view, level, legal);
    if (chosen !== null && chosen !== undefined && legal.includes(chosen)) return chosen;
  } catch {
    // Fall through to a random legal action.
  }

  try {
    const pool = nonAlone(legal);
    return pickRandom(pool.length > 0 ? pool : legal) || legal[0] || null;
  } catch {
    return legal[0] || null;
  }
}

export default chooseEuchreAction;
