// Euchre table view: fullscreen 4-seat partnership table, waiting room,
// bidding/discard/play controls, results/rematch, share/participants,
// connection recovery, leave confirmation.
import {
  GAMES,
  ROLES,
  TABLE_STATUS,
  CLOSE_REASONS,
  ERRORS,
  isGameId
} from '../../shared/protocol.js';
import { tableShareUrl } from '../config.js';
import { isAiSeat, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';
import { esc, escAttr, stableStringify } from '../util.js';
import { icon } from '../icons.js';
import {
  aiPortraitMeta,
  hydratePortraits,
  openRulesFor,
  portraitForPerson,
  serializeAvatarForWire
} from '../avatar-ui.js';
import { recordResult } from '../records.js';
import { playSound } from '../sound.js';

const GAME = 'euchre';
const POSITIONS = ['South', 'West', 'North', 'East'];
const ROLE_SET = new Set(Object.values(ROLES));
const TIMEOUTS = { seat: 7000, action: 5000, rematch: 6000 };
const MSG = {
  STATE: 'euchreState',
  ACTION: 'euchreAction',
  TAKE_SEAT: 'takeSeat',
  WATCH: 'watch',
  LEAVE: 'leave',
  REMATCH: 'rematch',
  RESYNC: 'resync',
  ERROR: 'error',
  CLOSED: 'closed',
  NOTICE: 'notice'
};

const SUITS = {
  S: { glyph: '♠', name: 'Spades', color: 'black', red: false },
  H: { glyph: '♥', name: 'Hearts', color: 'red', red: true },
  D: { glyph: '♦', name: 'Diamonds', color: 'red', red: true },
  C: { glyph: '♣', name: 'Clubs', color: 'black', red: false }
};
const SUIT_ORDER = ['S', 'H', 'D', 'C'];

/* ------------------------------ Card helpers ------------------------------ */

function suitOf(card) {
  return typeof card === 'string' && card ? card.charAt(0) : '';
}

function rankOf(card) {
  return typeof card === 'string' ? card.slice(1) : '';
}

function suitMeta(suit) {
  return SUITS[suit] || { glyph: '', name: 'Unknown', color: 'black', red: false };
}

function isRedCard(card) {
  return suitMeta(suitOf(card)).red;
}

function sameColorSuits(a, b) {
  const ma = SUITS[a];
  const mb = SUITS[b];
  return Boolean(ma && mb && ma.red === mb.red);
}

function isTrumpCard(card, trump) {
  if (!card || !trump || !SUITS[trump]) return false;
  const suit = suitOf(card);
  if (suit === trump) return true;
  return rankOf(card) === 'J' && sameColorSuits(suit, trump);
}

function cardLabel(card) {
  if (!card) return '';
  return `${rankOf(card)}${suitMeta(suitOf(card)).glyph}`;
}

function cardAria(card) {
  if (!card) return 'card';
  return `${rankOf(card)} of ${suitMeta(suitOf(card)).name}`;
}

function cardFaceHtml(card) {
  const meta = suitMeta(suitOf(card));
  return `<span class="euchre-card-corner"><span class="euchre-card-rank">${esc(rankOf(card))}</span><span class="euchre-card-suit" aria-hidden="true">${meta.glyph}</span></span><span class="euchre-card-center" aria-hidden="true">${meta.glyph}</span>`;
}

function cardHtml(card, { trump = null, extra = '' } = {}) {
  const color = isRedCard(card) ? 'red' : 'black';
  const isTrump = isTrumpCard(card, trump);
  return `<span class="euchre-card suit-${color}${isTrump ? ' is-trump' : ''}${extra ? ` ${extra}` : ''}" data-card="${escAttr(card)}" aria-label="${escAttr(cardAria(card))}">${cardFaceHtml(card)}</span>`;
}

function suitText(suit) {
  if (!suit || !SUITS[suit]) return '—';
  const meta = SUITS[suit];
  return `${meta.glyph} ${meta.name}`;
}

/* ------------------------------- View factory ------------------------------ */

export function createEuchreView({ root, ctx }) {
  root.innerHTML = `<div class="euchre-view" id="euchre-view"><div class="euchre-app" id="euchre-app"></div></div>`;
  const appEl = root.querySelector('#euchre-app');

  let active = false;
  let tableId = null;
  let requestedMode = 'visitor';

  let tableSnapshot = null;
  let view = null;
  let you = null;
  let selfRole = null;
  let mySeat = null;

  let closed = false;
  let fatal = false;
  let leaving = false;
  let leavingSent = false;

  let actionPending = false;
  let actionTimer = null;
  let seatTimer = null;
  let rematchTimer = null;
  let rematchPending = false;

  let pendingSeatAction = null;
  let chooserError = '';
  let autoWatchSent = false;
  let autoJoinSent = false;

  let aloneSelected = false;
  let aloneHandNumber = null;

  let trackedUpCard = null;
  let trackedUpSuit = null;
  let trackedUpHandNumber = null;

  let chooserModal = null;
  let shareModal = null;
  let participantsDrawer = null;
  let resultsModal = null;
  let resultsOpenKey = '';
  let resultsDismissedKey = '';
  let connectionStatus = null;
  let reconnecting = false;

  let soundBaselineSet = false;
  let soundFinishedKey = '';
  let soundWasFinished = false;
  let soundActionKeyPrev = '';

  /* ------------------------------- Helpers -------------------------------- */

  function seatAt(index) {
    const seats = Array.isArray(tableSnapshot?.seats) ? tableSnapshot.seats : [];
    const seat = seats[index];
    return seat && typeof seat === 'object' ? seat : null;
  }

  function computeMySeat(msg) {
    const youObj = msg.you || {};
    if (youObj.role === ROLES.SPECTATOR || youObj.role === ROLES.VISITOR) return null;
    if (Number.isInteger(youObj.seat)) return youObj.seat;
    const v = msg.view;
    if (v && Number.isInteger(v.youSeat)) return v.youSeat;
    if (youObj.role === ROLES.HOST) return 0;
    if (youObj.role === ROLES.GUEST) {
      const seats = Array.isArray(msg.table?.seats) ? msg.table.seats : [];
      const idx = seats.findIndex(
        (seat) => seat && !isAiSeat(seat) && !seat.reserved && seat.sessionId === youObj.sessionId
      );
      if (idx >= 0) return idx;
    }
    return null;
  }

  function seatName(index) {
    if (!Number.isInteger(index) || index < 0 || index > 3) return 'Player';
    const seat = seatAt(index);
    if (seat?.nickname) return seat.nickname;
    if (index === 0 && tableSnapshot?.hostName) return tableSnapshot.hostName;
    return POSITIONS[index] || 'Player';
  }

  function aiDifficultyLabel(difficulty) {
    if (typeof difficulty !== 'string') return '';
    return AI_DIFFICULTY_LABELS[difficulty] || difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  }

  function aiLabel(seat) {
    const label = aiDifficultyLabel(seat?.difficulty);
    return label ? `AI · ${label}` : 'AI';
  }

  function selfIdentity() {
    try {
      return ctx.getIdentity();
    } catch {
      return {};
    }
  }

  function seatPortrait(seat, { size = 30, className = 'euchre-seat-avatar', state = 'idle' } = {}) {
    if (!seat) return '';
    const ai = isAiSeat(seat);
    const meta = ai ? aiPortraitMeta(GAME, { ...seat, id: seat.opponentId, name: seat.nickname || 'AI opponent' }) : null;
    return portraitForPerson(seat, {
      gameId: GAME,
      self: selfIdentity(),
      size,
      className,
      state,
      accent: meta ? meta.accent : '',
      decorative: true
    });
  }

  function winningTeam() {
    if (!view) return null;
    if (view.winner === 0 || view.winner === 1) return view.winner;
    const scores = Array.isArray(view.scores) ? view.scores : [0, 0];
    if ((scores[0] ?? 0) === (scores[1] ?? 0)) return null;
    return (scores[0] ?? 0) > (scores[1] ?? 0) ? 0 : 1;
  }

  function roleLabel() {
    if (selfRole === ROLES.HOST) return 'Host';
    if (selfRole === ROLES.GUEST) return 'Guest';
    if (selfRole === ROLES.SPECTATOR) return 'Spectator';
    if (selfRole === ROLES.VISITOR) return 'Visitor';
    return '';
  }

  function amHost() {
    return Boolean(
      selfRole === ROLES.HOST &&
        you &&
        tableSnapshot &&
        you.sessionId === tableSnapshot.hostSessionId
    );
  }

  function teamName(team) {
    if (mySeat !== null) return team === mySeat % 2 ? 'Us' : 'Them';
    return team === 0 ? 'North/South' : 'East/West';
  }

  function teamMembers(team) {
    return team === 0 ? 'South + North' : 'West + East';
  }

  function tableOpenCount() {
    const seats = Array.isArray(tableSnapshot?.seats) ? tableSnapshot.seats : [];
    if (seats.length) {
      return seats.slice(0, 4).filter((seat) => !seat).length;
    }
    return Number.isFinite(tableSnapshot?.open) ? Math.max(0, tableSnapshot.open) : 0;
  }

  function hasOpenSeat() {
    return tableOpenCount() > 0;
  }

  function isSittingOut(index) {
    if (!view) return false;
    if (Array.isArray(view.sittingOut) && view.sittingOut[index] === true) return true;
    if (
      view.alone &&
      Number.isInteger(view.makerSeat) &&
      index === (view.makerSeat + 2) % 4
    ) {
      return true;
    }
    if (view.sitsOut && mySeat === index) return true;
    return false;
  }

  function legalActions() {
    return view && Array.isArray(view.legalActions) ? view.legalActions : [];
  }

  function isFinished() {
    return Boolean(
      tableSnapshot &&
        (tableSnapshot.status === TABLE_STATUS.FINISHED ||
          view?.status === 'finished' ||
          view?.phase === 'finished')
    );
  }

  function viewerCanAct() {
    if (!active || !view || mySeat === null || closed || fatal || leaving) return false;
    if (isFinished()) return false;
    if (isSittingOut(mySeat)) return false;
    if (view.status === 'playing' && view.status !== 'finished') {
      // ok
    }
    return legalActions().length > 0;
  }

  function getTurnedDownSuit(v) {
    if (!v) return null;
    const explicit =
      v.turnedDownSuit || v.turnedSuit || v.bidding?.turnedDownSuit || null;
    if (explicit && SUITS[explicit]) return explicit;
    if (v.bidding?.round === 2 && trackedUpSuit && trackedUpHandNumber === v.handNumber) {
      return trackedUpSuit;
    }
    return null;
  }

  function findPlayAction(card) {
    return legalActions().find((a) => a && a.type === 'play' && a.card === card) || null;
  }

  function findDiscardAction(card) {
    return legalActions().find((a) => a && a.type === 'discard' && a.card === card) || null;
  }

  function pickBidAction(type, suit = null) {
    const list = legalActions().filter((a) => {
      if (!a || a.type !== type) return false;
      if (suit !== null && a.suit !== suit) return false;
      return true;
    });
    if (!list.length) return null;
    if (type === 'pass') return list[0];
    if (aloneSelected) {
      const alone = list.find((a) => a.alone === true);
      if (alone) return alone;
    }
    const normal = list.find((a) => a.alone !== true);
    return normal || list[0];
  }

  function currentResultsKey() {
    if (!tableSnapshot || !view || !isFinished()) return '';
    const scores = Array.isArray(view.scores) ? view.scores.join('-') : '';
    return `${view.handNumber ?? 0}:${view.winner ?? 'x'}:${scores}:${view.lastHand?.handNumber ?? ''}`;
  }

  /* --------------------------- Last hand summary -------------------------- */

  function lastHandParts(lastHand) {
    if (!lastHand) return { base: '', headline: '', text: '' };
    const team =
      lastHand.scoringTeam === 0 || lastHand.scoringTeam === 1 ? lastHand.scoringTeam : null;
    const side = team === null ? 'Team' : team === lastHand.makerTeam ? 'Makers' : 'Defenders';
    const points = Number.isFinite(lastHand.points) ? lastHand.points : 0;
    const base = `${side} team scored ${points}`;
    let headline = 'Hand complete';
    if (lastHand.euchred) headline = 'Euchre!';
    else if (lastHand.march) headline = lastHand.alone ? 'Loner march!' : 'March!';
    else if (lastHand.alone) headline = 'Loner made it';
    else headline = 'Hand made';
    return { base, headline, text: `${base} — ${headline}` };
  }

  function shouldShowLastHand() {
    if (!view || !view.lastHand) return false;
    if (isFinished()) return true;
    const lh = view.lastHand;
    const betweenHands =
      lh.handNumber === undefined ||
      lh.handNumber === null ||
      lh.handNumber !== view.handNumber;
    return Boolean(view.phase === 'bidding' && betweenHands);
  }

  function lastHandBannerHtml() {
    if (!shouldShowLastHand()) return '';
    const lh = view.lastHand;
    const parts = lastHandParts(lh);
    return `<div class="euchre-last-hand" role="status" data-last-hand="${escAttr(lh.handNumber ?? '')}">
      <strong>${esc(parts.base)}</strong><span>${esc(parts.headline)}</span>
    </div>`;
  }

  /* ------------------------------- Seat HTML ------------------------------ */

  function backCountsHtml(count) {
    const n = Math.max(0, Math.min(6, Number.isFinite(count) ? count : 0));
    if (!n) return '';
    const backs = Array.from({ length: n }, () => '<span class="euchre-mini-back" aria-hidden="true"></span>').join('');
    return `<span class="euchre-seat-cards" aria-label="${n} card${n === 1 ? '' : 's'} in hand">${backs}<span class="euchre-count-num" aria-hidden="true">${n}</span></span>`;
  }

  function renderSeat(index, { waiting = false } = {}) {
    const seat = seatAt(index);
    const isAI = Boolean(seat && isAiSeat(seat));
    const occupied = Boolean(seat && !seat.reserved);
    const isMe = Boolean(seat && you && !isAI && !seat.reserved && seat.sessionId === you.sessionId);
    const mine = mySeat === index || isMe;
    const team = index % 2;
    const v = view || {};
    const live = !waiting && !isFinished();
    const active = Boolean(live && occupied && v.turn === index);
    const dealer = Boolean(!waiting && occupied && Number.isInteger(v.dealer) && v.dealer === index);
    const maker = Boolean(!waiting && occupied && Number.isInteger(v.makerSeat) && v.makerSeat === index);
    const sittingOut = Boolean(!waiting && occupied && isSittingOut(index));

    const name = seat
      ? seat.nickname || (index === 0 ? tableSnapshot?.hostName || 'Host' : 'Player')
      : 'Open seat';

    const classes = ['euchre-seat', `is-team-${team}`, `seat-${POSITIONS[index].toLowerCase()}`];
    if (!seat) classes.push('is-open');
    if (occupied) classes.push('is-occupied');
    if (isAI) classes.push('is-ai');
    if (mine) classes.push('is-me');
    if (active) classes.push('is-active');
    if (dealer) classes.push('is-dealer');
    if (maker) classes.push('is-maker');
    if (sittingOut) classes.push('is-sitting-out');
    if (seat?.reserved) classes.push('is-reserved');

    let avatar;
    if (!seat) {
      avatar = '<span class="euchre-seat-avatar is-open" aria-hidden="true">+</span>';
    } else {
      let portraitState = 'idle';
      if (seat.reserved) portraitState = 'joining';
      else if (isAI && active) portraitState = 'thinking';
      else if (!waiting && isFinished() && occupied) {
        const winner = winningTeam();
        if (winner === 0 || winner === 1) portraitState = winner === team ? 'win' : 'loss';
      }
      avatar = seatPortrait(seat, {
        size: 30,
        className: `euchre-seat-avatar${isAI ? ' is-ai' : ' is-human'}${seat.reserved ? ' is-reserved' : ''}`,
        state: portraitState
      });
    }

    const tags = [];
    tags.push(`<span class="euchre-seat-pos">${POSITIONS[index]}</span>`);
    if (isAI) {
      tags.push(`<span class="euchre-seat-tag is-ai">${esc(aiLabel(seat))}</span>`);
    } else if (isMe) {
      tags.push('<span class="euchre-seat-tag is-you">You</span>');
    } else if (occupied) {
      tags.push(
        `<span class="euchre-seat-tag">${tableSnapshot?.hostSessionId && seat?.sessionId === tableSnapshot.hostSessionId ? 'Host' : 'Guest'}</span>`
      );
    } else {
      tags.push('<span class="euchre-seat-tag is-open">Open</span>');
    }

    if (active) {
      const label = isAI ? 'Thinking…' : mine ? 'Your turn' : 'Playing…';
      tags.push(`<span class="euchre-turn-tag">${esc(label)}</span>`);
    }
    if (sittingOut) tags.push('<span class="euchre-sitout-tag">Sitting out</span>');

    let dealerChip = '';
    if (dealer) dealerChip = '<span class="euchre-dealer-chip" title="Dealer" aria-label="Dealer">Dealer</span>';
    let makerChip = '';
    if (maker) {
      makerChip = `<span class="euchre-maker-chip" title="Maker">${v.alone ? 'Maker · Alone' : 'Maker'}</span>`;
    }

    let countsHtml = '';
    if (!waiting && occupied && !(isMe && !sittingOut)) {
      let count = 0;
      if (Array.isArray(v.handCounts) && Number.isInteger(v.handCounts[index])) {
        count = v.handCounts[index];
      } else if (v.phase) {
        count = v.phase === 'discard' && v.dealer === index ? 6 : 5;
      }
      countsHtml = backCountsHtml(count);
    }

    const aria = [
      `${POSITIONS[index]} seat`,
      name,
      isAI ? `AI ${aiDifficultyLabel(seat?.difficulty)}` : occupied ? (isMe ? 'you' : 'human') : 'open seat',
      `team ${team === 0 ? 'South and North' : 'West and East'}`,
      dealer ? 'dealer' : '',
      maker ? 'maker' : '',
      active ? (isAI ? 'thinking' : mine ? 'your turn' : 'playing') : '',
      sittingOut ? 'sitting out' : ''
    ]
      .filter(Boolean)
      .join(', ');

    return `<section class="${classes.join(' ')}" data-seat-index="${index}" data-team="${team}" data-position="${POSITIONS[index]}" aria-label="${escAttr(aria)}">
      <div class="euchre-seat-head">
        ${avatar}${isAI ? `<span class="ai-legacy-glyph" hidden>${esc(seat.avatar || '')}</span>` : ''}
        <div class="euchre-seat-id">
          <span class="euchre-seat-name">${esc(name)}</span>
          <span class="euchre-seat-tags">${tags.join('')}</span>
        </div>
        <div class="euchre-seat-chips">${dealerChip}${makerChip}</div>
      </div>
      ${countsHtml}
    </section>`;
  }

  /* ------------------------------- Top bar -------------------------------- */

  function renderTopbar({ waiting = false } = {}) {
    const role = roleLabel();
    const roleChip = role
      ? `<span class="euchre-role-chip" data-role="${escAttr(selfRole || '')}">${esc(role)}</span>`
      : '';
    const number = tableSnapshot?.number;
    const tableChip = number != null ? `<span class="euchre-table-chip">Table ${esc(String(number))}</span>` : '';

    if (waiting) {
      return `<header class="euchre-topbar is-waiting">
        <div class="euchre-title-wrap">
          <span class="euchre-title">Euchre</span>
          ${tableChip}
          ${roleChip}
        </div>
        <span class="euchre-waiting-pill">Waiting for players</span>
      </header>`;
    }

    const v = view || {};
    const scores = Array.isArray(v.scores) ? v.scores : [0, 0];
    const score0 = Number.isFinite(scores[0]) ? scores[0] : 0;
    const score1 = Number.isFinite(scores[1]) ? scores[1] : 0;
    const target = v.target ?? tableSnapshot?.options?.targetScore ?? 10;
    const winner = v.winner === 0 || v.winner === 1 ? v.winner : null;
    const myTeam = mySeat !== null ? mySeat % 2 : null;

    const scoreBox = (team, score) => {
      const isMine = myTeam === team;
      const isWinner = winner === team;
      const leading = score > (team === 0 ? score1 : score0);
      const cls = [
        'euchre-score-box',
        `is-team-${team}`,
        isMine ? 'is-mine' : '',
        leading ? 'is-leading' : '',
        isWinner ? 'is-winner' : ''
      ]
        .filter(Boolean)
        .join(' ');
      return `<div class="${cls}" data-team="${team}" data-score="${score}" aria-label="${escAttr(`${teamName(team)} ${teamMembers(team)} score ${score}`)}">
        <span class="euchre-team-label">${esc(teamName(team))}</span>
        <strong class="euchre-score-value">${score}</strong>
        <span class="euchre-team-members">${teamMembers(team)}</span>
      </div>`;
    };

    const trump = v.trump && SUITS[v.trump] ? v.trump : null;
    let trumpHtml;
    if (trump) {
      const meta = SUITS[trump];
      trumpHtml = `<span class="euchre-trump-suit suit-${meta.color}"><span aria-hidden="true">${meta.glyph}</span> ${esc(meta.name)}</span>`;
    } else if (v.phase === 'bidding' && v.bidding?.round !== 2 && v.upCard) {
      trumpHtml = `<span class="euchre-trump-suit suit-${isRedCard(v.upCard) ? 'red' : 'black'}">Up card <span aria-hidden="true">${suitMeta(suitOf(v.upCard)).glyph}</span></span>`;
    } else if (v.phase === 'bidding' && v.bidding?.round === 2) {
      const turned = getTurnedDownSuit(v);
      trumpHtml = turned
        ? `<span class="euchre-trump-suit is-turned">Turned down <span class="suit-${suitMeta(turned).color}">${suitMeta(turned).glyph}</span></span>`
        : '<span class="euchre-trump-suit is-turned">No trump yet</span>';
    } else {
      trumpHtml = '<span class="euchre-trump-suit is-turned">No trump</span>';
    }

    const tricks = Array.isArray(v.tricksByTeam) ? v.tricksByTeam : [0, 0];
    const handNumber = Number.isFinite(v.handNumber) ? v.handNumber : '—';

    return `<header class="euchre-topbar">
      <div class="euchre-title-wrap">
        <span class="euchre-title">Euchre</span>
        ${tableChip}
        ${roleChip}
      </div>
      <div class="euchre-scoreboard" aria-label="Scoreboard">
        ${scoreBox(0, score0)}
        ${scoreBox(1, score1)}
      </div>
      <div class="euchre-meta">
        <span class="euchre-deal">Hand ${esc(String(handNumber))}</span>
        <span class="euchre-target">to ${esc(String(target))}</span>
        <span class="euchre-trump" aria-label="Trump">${trumpHtml}</span>
        <span class="euchre-tricks" aria-label="Tricks won">Tricks ${esc(String(tricks[0] ?? 0))}–${esc(String(tricks[1] ?? 0))}</span>
      </div>
    </header>`;
  }

  /* ----------------------------- Center / trick --------------------------- */

  function renderTrick() {
    const v = view || {};
    const currentPlays = Array.isArray(v.trick?.plays) ? v.trick.plays : [];
    const lastPlays = Array.isArray(v.lastTrick?.plays) ? v.lastTrick.plays : [];
    const activeCount = v.alone ? 3 : 4;
    const currentComplete = currentPlays.length >= activeCount;
    const currentMatchesLast = Boolean(
      lastPlays.length > 0 &&
        currentPlays.length === lastPlays.length &&
        currentPlays.every((p) => lastPlays.some((q) => q && p && q.seat === p.seat && q.card === p.card))
    );
    const showingLast = currentPlays.length === 0 && lastPlays.length > 0;
    const plays = showingLast ? lastPlays : currentPlays;
    const winnerSeat = showingLast
      ? Number.isInteger(v.lastTrick?.winnerSeat)
        ? v.lastTrick.winnerSeat
        : null
      : currentComplete && currentMatchesLast && Number.isInteger(v.lastTrick?.winnerSeat)
        ? v.lastTrick.winnerSeat
        : null;

    const hasAnyPlay = plays.length > 0;
    const slotHtml = (index) => {
      if (!hasAnyPlay) return '';
      const play = plays.find((p) => p && p.seat === index);
      const out = isSittingOut(index);
      let inner;
      if (play && play.card) {
        const winnerCls = winnerSeat === index ? ' is-winner' : '';
        inner = `<div class="euchre-trick-card-wrap${winnerCls}">${cardHtml(play.card, { trump: v.trump || null, extra: 'euchre-trick-card' })}</div>`;
      } else if (out) {
        inner = '<span class="euchre-trick-empty is-out">Out</span>';
      } else {
        inner = '<span class="euchre-trick-empty" aria-hidden="true"></span>';
      }
      const label = `${POSITIONS[index]}${play?.card ? `: ${cardAria(play.card)}` : out ? ': sitting out' : ': empty'}`;
      return `<div class="euchre-trick-slot slot-${POSITIONS[index].toLowerCase()}${winnerSeat === index ? ' is-winner' : ''}" data-slot-seat="${index}"${winnerSeat === index ? ' data-winner="1"' : ''} aria-label="${escAttr(label)}">${inner}</div>`;
    };

    const centerSuit = v.trump && SUITS[v.trump] ? v.trump : v.upCard ? suitOf(v.upCard) : null;
    const centerColor = centerSuit
      ? suitMeta(centerSuit).red
        ? 'red'
        : 'black'
      : '';
    const centerGlyph = centerSuit ? suitMeta(centerSuit).glyph : '🃏';

    return `<div class="euchre-trick${showingLast ? ' is-last-trick' : ''}${winnerSeat !== null ? ' has-winner' : ''}" data-phase="${escAttr(v.phase || '')}">
      <div class="euchre-trick-grid">
        ${slotHtml(2)}
        ${slotHtml(1)}
        <div class="euchre-trick-center${centerColor ? ` suit-${centerColor}` : ''}" aria-hidden="true">${centerGlyph}</div>
        ${slotHtml(3)}
        ${slotHtml(0)}
      </div>
    </div>`;
  }

  function centerStatusText() {
    if (!view) return tableSnapshot?.status === 'waiting' ? 'Waiting for players' : 'Loading table…';
    if (isFinished()) return 'Match complete';
    const turn = view.turn;
    const name = seatName(turn);
    const ai = isAiSeat(seatAt(turn));
    if (view.phase === 'bidding') {
      if (view.bidding?.forcedDealer || view.forcedDealer) return 'Dealer must name trump';
      if (mySeat !== null && view.turn === mySeat) return 'Your turn to bid';
      if (ai) return `${name} is thinking…`;
      return `${name} is bidding…`;
    }
    if (view.phase === 'discard') {
      if (mySeat !== null && view.turn === mySeat) return 'Pick up the card and discard';
      return ai ? `${name} is thinking…` : `${name} is discarding…`;
    }
    if (view.phase === 'playing') {
      if (mySeat !== null && isSittingOut(mySeat)) return 'Sitting out this hand';
      if (ai) return `${name} is thinking…`;
      if (mySeat !== null && view.turn === mySeat) return 'Your turn — play a card';
      return `${name} is playing…`;
    }
    return '';
  }

  function renderCenter() {
    const v = view || {};
    const round = v.bidding?.round === 2 ? 2 : 1;
    const upCard = v.phase === 'bidding' && round === 1 && v.upCard ? v.upCard : null;
    const canOrderUp =
      Boolean(upCard) &&
      viewerCanAct() &&
      !actionPending &&
      legalActions().some((a) => a && a.type === 'orderUp');
    const turnedDown = v.phase === 'bidding' && round === 2 ? getTurnedDownSuit(v) : null;

    let upCardHtml = '';
    if (upCard) {
      if (canOrderUp) {
        upCardHtml = `<div class="euchre-upcard is-clickable">
          <button type="button" class="euchre-upcard-btn" data-euchre-order-up aria-label="${escAttr(`Order up ${cardAria(upCard)}`)}">
            ${cardHtml(upCard, { extra: 'euchre-upcard-card' })}
            <span class="euchre-upcard-cta">Order up</span>
          </button>
        </div>`;
      } else {
        upCardHtml = `<div class="euchre-upcard">
          <span class="euchre-upcard-label">Up card</span>
          ${cardHtml(upCard, { extra: 'euchre-upcard-card' })}
        </div>`;
      }
    }

    let trickNote = '';
    if (v.lastTrick && Array.isArray(v.lastTrick.plays) && v.lastTrick.plays.length) {
      const winner = Number.isInteger(v.lastTrick.winnerSeat) ? v.lastTrick.winnerSeat : null;
      if (winner !== null && (v.trick?.plays?.length || 0) > 0) {
        const wt = v.lastTrick.winnerTeam;
        trickNote = `<p class="euchre-last-trick-note">Last trick: ${esc(seatName(winner))}${wt === 0 || wt === 1 ? ` (${esc(teamName(wt))})` : ''}</p>`;
      } else if (winner !== null) {
        trickNote = `<p class="euchre-last-trick-note">Last trick: ${esc(seatName(winner))}${v.lastTrick.winnerTeam === 0 || v.lastTrick.winnerTeam === 1 ? ` (${esc(teamName(v.lastTrick.winnerTeam))})` : ''} won</p>`;
      }
    }

    return `<div class="euchre-center" role="region" aria-label="Trick and table status">
      ${lastHandBannerHtml()}
      ${upCardHtml}
      ${turnedDown ? `<div class="euchre-turned-down">Turned down: <span class="suit-${suitMeta(turnedDown).color}">${esc(suitText(turnedDown))}</span></div>` : ''}
      ${renderTrick()}
      ${trickNote}
      <p class="euchre-center-status">${esc(centerStatusText())}</p>
    </div>`;
  }

  /* ------------------------------ Bidding UI ------------------------------ */

  function renderBiddingPanel() {
    if (!view) return '';
    const phase = view.phase;
    const legal = legalActions();
    const canAct = viewerCanAct();
    const aloneAvailable = legal.some((a) => a && a.alone === true);
    const aloneToggle = aloneAvailable
      ? `<label class="euchre-alone-toggle" for="euchre-alone-toggle"><input type="checkbox" id="euchre-alone-toggle" data-euchre-alone ${aloneSelected ? 'checked' : ''}><span>Go alone</span></label>`
      : '';
    const disabled = actionPending ? 'disabled' : '';

    if (phase === 'bidding') {
      const round = view.bidding?.round === 2 ? 2 : 1;
      const forced = Boolean(view.bidding?.forcedDealer || view.forcedDealer);
      const turnedDown = round === 2 ? getTurnedDownSuit(view) : null;
      if (canAct) {
        if (round === 1) {
          const up = view.upCard;
          const orderBtn = legal.some((a) => a && a.type === 'orderUp')
            ? `<button type="button" class="btn btn-primary euchre-bid-btn" data-euchre-order-up ${disabled}>Order up${up ? ` ${esc(cardLabel(up))}` : ''}</button>`
            : '';
          const passBtn = legal.some((a) => a && a.type === 'pass')
            ? `<button type="button" class="btn btn-secondary euchre-bid-btn" data-euchre-pass ${disabled}>Pass</button>`
            : '';
          return `<div class="euchre-bidding-panel is-my-turn is-round-1" data-phase="bidding" data-round="1">
            <div class="euchre-bidding-text">
              <strong>Your turn to bid</strong>
              <span>${up ? `Up card: ${esc(cardLabel(up))}` : 'Order up or pass'}</span>
            </div>
            <div class="euchre-bidding-actions">${orderBtn}${passBtn}${aloneToggle}</div>
          </div>`;
        }
        const suits = SUIT_ORDER.filter((suit) =>
          legal.some((a) => a && a.type === 'nameTrump' && a.suit === suit)
        );
        const suitBtns = suits
          .map((suit) => {
            const meta = SUITS[suit];
            return `<button type="button" class="euchre-suit-btn suit-${meta.color}" data-euchre-name-trump="${suit}" ${disabled} aria-label="Name ${meta.name} as trump"><span class="euchre-suit-glyph" aria-hidden="true">${meta.glyph}</span><span class="euchre-suit-name">${esc(meta.name)}</span></button>`;
          })
          .join('');
        const passBtn =
          legal.some((a) => a && a.type === 'pass') && !forced
            ? `<button type="button" class="btn btn-secondary euchre-bid-btn" data-euchre-pass ${disabled}>Pass</button>`
            : '';
        return `<div class="euchre-bidding-panel is-my-turn is-round-2${forced ? ' is-forced' : ''}" data-phase="bidding" data-round="2">
          <div class="euchre-bidding-text">
            <strong>${forced ? 'Dealer must name trump' : 'Name trump'}</strong>
            <span>${turnedDown ? `Turned down: ${esc(suitText(turnedDown))}` : 'Choose a suit for trump'}</span>
          </div>
          <div class="euchre-bidding-actions euchre-suit-picker">${suitBtns}${passBtn}${aloneToggle}</div>
        </div>`;
      }

      const passes = Array.isArray(view.bidding?.passed) ? view.bidding.passed : [];
      const passText = passes.length
        ? `Passed: ${passes.map((seat) => seatName(seat)).join(', ')}`
        : 'No passes yet';
      const turnName = seatName(view.turn);
      const turnAI = isAiSeat(seatAt(view.turn));
      let turnText;
      if (forced) turnText = 'Dealer must name trump';
      else if (turnAI) turnText = `${turnName} is thinking…`;
      else if (mySeat !== null && view.turn === mySeat) turnText = 'Your turn to bid';
      else turnText = `${turnName} is bidding…`;
      return `<div class="euchre-bidding-panel is-waiting" data-phase="bidding" data-round="${round}">
        <div class="euchre-bidding-text">
          <strong>Bidding · Round ${round}</strong>
          <span>${esc(passText)}</span>
        </div>
        <p class="euchre-thinking${turnAI ? ' is-ai' : ''}">${esc(turnText)}</p>
        ${round === 2 && turnedDown ? `<p class="euchre-turned-down">Turned down: <span class="suit-${suitMeta(turnedDown).color}">${esc(suitText(turnedDown))}</span></p>` : ''}
      </div>`;
    }

    if (phase === 'discard') {
      if (mySeat !== null && view.turn === mySeat && legal.some((a) => a && a.type === 'discard')) {
        const upText =
          trackedUpCard && trackedUpHandNumber === view.handNumber
            ? `Pick up ${cardLabel(trackedUpCard)} and discard a card`
            : 'Pick up the up card and discard a card';
        return `<div class="euchre-bidding-panel is-my-turn is-discard" data-phase="discard">
          <div class="euchre-bidding-text">
            <strong>${esc(upText)}</strong>
            <span>Choose a card from your hand to discard.</span>
          </div>
        </div>`;
      }
      const turnName = seatName(view.turn);
      const turnAI = isAiSeat(seatAt(view.turn));
      const text = turnAI
        ? `${turnName} is thinking…`
        : `${turnName} is picking up the card and discarding…`;
      return `<div class="euchre-bidding-panel is-waiting" data-phase="discard">
        <div class="euchre-bidding-text">
          <strong>Dealer discard</strong>
          <span>${esc(text)}</span>
        </div>
      </div>`;
    }

    if (phase === 'playing') {
      if (canAct) {
        return `<div class="euchre-bidding-panel is-my-turn is-playing" data-phase="playing">
          <div class="euchre-bidding-text">
            <strong>Your turn — play a card</strong>
            <span>Choose a legal card from your hand.</span>
          </div>
        </div>`;
      }
      if (mySeat !== null && isSittingOut(mySeat)) {
        return `<div class="euchre-bidding-panel is-waiting is-sitting-out" data-phase="playing">
          <div class="euchre-bidding-text">
            <strong>You are sitting out this hand</strong>
            <span>Your partner went alone.</span>
          </div>
        </div>`;
      }
      const turnName = seatName(view.turn);
      const turnAI = isAiSeat(seatAt(view.turn));
      let text;
      if (turnAI) text = `${turnName} is thinking…`;
      else if (mySeat !== null && view.turn === mySeat) text = 'Waiting for the table…';
      else text = `${turnName} is playing…`;
      return `<div class="euchre-bidding-panel is-waiting" data-phase="playing">
        <div class="euchre-bidding-text">
          <strong>Playing</strong>
          <span>${esc(text)}</span>
        </div>
      </div>`;
    }

    return `<div class="euchre-bidding-panel is-finished" data-phase="${escAttr(phase || '')}">
      <div class="euchre-bidding-text">
        <strong>${isFinished() ? 'Match complete' : 'Hand complete'}</strong>
        <span>${isFinished() ? 'Final scores are on the board.' : 'Next hand starting…'}</span>
      </div>
    </div>`;
  }

  /* -------------------------------- Hand UI ------------------------------- */

  function renderHandTray() {
    const panel = renderBiddingPanel();
    const hiddenHand = !view || view.hand === null || view.hand === undefined;
    let row;

    if (hiddenHand) {
      const text =
        selfRole === ROLES.SPECTATOR
          ? 'Spectating · hands are hidden'
          : selfRole === ROLES.VISITOR
            ? 'Take a seat or watch · hands are hidden'
            : view
              ? 'No cards in hand'
              : 'Waiting for the deal…';
      row = `<p class="euchre-hand-hidden">${esc(text)}</p>`;
    } else if (!Array.isArray(view.hand) || !view.hand.length) {
      row = '<p class="euchre-hand-hidden">No cards in hand</p>';
    } else {
      const phase = view.phase;
      const legal = legalActions();
      const playSet = new Set(legal.filter((a) => a && a.type === 'play').map((a) => a.card));
      const discardSet = new Set(legal.filter((a) => a && a.type === 'discard').map((a) => a.card));
      const canActNow = viewerCanAct() && !actionPending && !closed && !fatal && !leaving;
      const sittingOut = mySeat !== null && isSittingOut(mySeat);
      row = view.hand
        .map((card) => {
          let enabled = false;
          let mode = 'play';
          if (canActNow) {
            if (phase === 'playing') {
              mode = 'play';
              enabled = playSet.has(card);
            } else if (phase === 'discard' && view.turn === mySeat) {
              mode = 'discard';
              enabled = discardSet.has(card);
            }
          }
          const trump = view.trump || null;
          const isTrump = isTrumpCard(card, trump);
          const color = isRedCard(card) ? 'red' : 'black';
          const cls = [
            'euchre-card',
            'euchre-hand-card',
            `suit-${color}`,
            isTrump ? 'is-trump' : '',
            enabled ? 'is-playable' : '',
            sittingOut ? 'is-sitting-out' : ''
          ]
            .filter(Boolean)
            .join(' ');
          const label = `${cardAria(card)}${isTrump ? ' (trump)' : ''}`;
          const aria = enabled
            ? `${mode === 'discard' ? 'Discard' : 'Play'} ${label}`
            : `${label}${phase === 'playing' || phase === 'discard' ? ' (not playable)' : ''}`;
          const dataAttrs = enabled
            ? ` data-euchre-hand-card="${escAttr(card)}" data-mode="${mode}"`
            : '';
          return `<button type="button" class="${cls}" data-card="${escAttr(card)}"${dataAttrs} ${enabled ? '' : 'disabled'} aria-label="${escAttr(aria)}">${cardFaceHtml(card)}</button>`;
        })
        .join('');
    }

    return `<div class="euchre-hand-head">${panel}</div>
      <div class="euchre-hand-row" role="group" aria-label="Your hand">${row}</div>`;
  }

  /* ------------------------------ Waiting room ----------------------------- */

  function waitingActionsHtml() {
    const pending = pendingSeatAction !== null;
    const open = hasOpenSeat();
    const disabled = pending ? 'disabled' : '';
    if (selfRole === ROLES.VISITOR) {
      return `<div class="euchre-waiting-actions">
        ${
          open
            ? `<button type="button" class="btn btn-primary" data-euchre-take-seat ${disabled}>${pendingSeatAction === 'join' ? 'Taking seat…' : 'Take open seat'}</button>`
            : ''
        }
        <button type="button" class="btn btn-secondary" data-euchre-watch ${disabled}>${pendingSeatAction === 'watch' ? 'Watching…' : 'Watch'}</button>
      </div>`;
    }
    if (selfRole === ROLES.SPECTATOR) {
      return '<p class="euchre-waiting-hint">You are watching. The game starts when all seats are filled.</p>';
    }
    if (amHost()) {
      return `<p class="euchre-waiting-hint">Share this table so others can take an open seat.</p>
        <button type="button" class="btn btn-secondary btn-small euchre-wait-share" data-euchre-wait-share>${icon('share')}<span>Share table</span></button>`;
    }
    return '<p class="euchre-waiting-hint">Waiting for players to fill the open seats.</p>';
  }

  function renderWaiting() {
    const open = tableOpenCount();
    const number = tableSnapshot?.number;
    return `<div class="euchre-shell is-waiting" data-status="waiting">
      ${renderTopbar({ waiting: true })}
      <div class="euchre-stage is-waiting">
        <div class="euchre-felt is-waiting">
          ${renderSeat(0, { waiting: true })}
          ${renderSeat(1, { waiting: true })}
          ${renderSeat(2, { waiting: true })}
          ${renderSeat(3, { waiting: true })}
          <div class="euchre-center euchre-waiting-center">
            <p class="euchre-waiting-kicker">Waiting room</p>
            <h2 class="euchre-waiting-title">Euchre${number != null ? ` · Table ${esc(String(number))}` : ''}</h2>
            <p class="euchre-open-count">${open} open seat${open === 1 ? '' : 's'}</p>
            ${chooserError ? `<p class="chooser-error" role="alert">${esc(chooserError)}</p>` : ''}
            ${waitingActionsHtml()}
          </div>
        </div>
      </div>
    </div>`;
  }

  function renderGame() {
    const status = tableSnapshot?.status || '';
    const classes = ['euchre-shell'];
    if (isFinished()) classes.push('is-finished');
    return `<div class="${classes.join(' ')}" data-status="${escAttr(status)}">
      ${renderTopbar()}
      <div class="euchre-stage">
        <div class="euchre-felt">
          ${renderSeat(0)}
          ${renderSeat(1)}
          ${renderSeat(2)}
          ${renderSeat(3)}
          ${renderCenter()}
        </div>
        <div class="euchre-hand-tray" id="euchre-hand-tray">
          ${renderHandTray()}
        </div>
      </div>
    </div>`;
  }

  function buildMarkup() {
    if (!tableSnapshot) {
      return '<div class="euchre-loading" role="status">Connecting to the table…</div>';
    }
    if (tableSnapshot.status === TABLE_STATUS.WAITING) return renderWaiting();
    return renderGame();
  }

  /* ------------------------------ Share modal ----------------------------- */

  function renderQr(container, text) {
    if (!container) return;
    container.replaceChildren();
    const qrFactory = window.qrcode;
    if (typeof qrFactory !== 'function') {
      container.classList.add('is-missing');
      container.textContent = 'QR unavailable';
      return;
    }
    try {
      const qr = qrFactory(0, 'M');
      qr.addData(text);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 2;
      const size = count + quiet * 2;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      svg.setAttribute('shape-rendering', 'crispEdges');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'QR code for this table');
      const bg = document.createElementNS(ns, 'rect');
      bg.setAttribute('width', String(size));
      bg.setAttribute('height', String(size));
      bg.setAttribute('fill', '#ffffff');
      svg.appendChild(bg);
      let d = '';
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
        }
      }
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', '#0a1024');
      svg.appendChild(path);
      container.classList.remove('is-missing');
      container.appendChild(svg);
    } catch {
      container.classList.add('is-missing');
      container.textContent = 'QR unavailable';
    }
  }

  async function copyText(text, input) {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        input.focus();
        input.select();
        input.setSelectionRange?.(0, text.length);
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
    }
    return ok;
  }

  function openShareModal() {
    if (!active || closed || fatal || !isGameId(GAME) || !tableId) return;
    if (shareModal?.isOpen()) return;
    const shareUrl = tableShareUrl(GAME, tableId);
    shareModal = ctx.ui.openModal({
      title: 'Share table',
      className: 'share-modal',
      dismissible: true,
      backdropClose: true,
      onClose: () => {
        shareModal = null;
      },
      body: `
        <div class="share-modal-body">
          <p class="share-hint">Share this link or QR code. Others take an open seat or watch.</p>
          <div class="share-link-row">
            <input id="share-link-input" class="share-input" type="text" readonly value="${escAttr(shareUrl)}" aria-label="Table link" data-autofocus>
            <button type="button" class="btn btn-secondary btn-small" id="share-copy-btn">${icon('copy')}<span>Copy</span></button>
          </div>
          <div class="share-qr" id="share-qr"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-share-close>Close</button>
          </div>
        </div>`
    });
    const input = shareModal.panel.querySelector('#share-link-input');
    const copyBtn = shareModal.panel.querySelector('#share-copy-btn');
    renderQr(shareModal.panel.querySelector('#share-qr'), shareUrl);
    copyBtn?.addEventListener('click', async () => {
      const ok = await copyText(shareUrl, input);
      if (ok) {
        copyBtn.innerHTML = `${icon('copy')}<span>Copied</span>`;
        ctx.ui.toast('Link copied');
      } else {
        input.select();
        ctx.ui.toast('Copy the selected link', { tone: 'error' });
      }
    });
    shareModal.panel.querySelectorAll('[data-share-close]').forEach((btn) => {
      btn.addEventListener('click', () => shareModal?.close());
    });
  }

  /* --------------------------- Participants drawer ------------------------ */

  function participantsMarkup() {
    if (!tableSnapshot) return '<p class="drawer-empty">No participants yet</p>';
    const seats = [0, 1, 2, 3].map((index) => {
      const seat = seatAt(index);
      const position = POSITIONS[index];
      if (!seat) {
        return `<li class="drawer-person euchre-drawer-person"><span class="person-dot seat-${index}"></span><span class="person-info"><strong>Open seat</strong><span class="drawer-tags"><span class="mini-tag">${position}</span><span class="mini-tag">Open</span></span></span></li>`;
      }
      const ai = isAiSeat(seat);
      const tags = [`<span class="mini-tag">${position}</span>`];
      if (ai) {
        tags.push(`<span class="mini-tag ai-tag">${esc(aiLabel(seat))}</span>`);
      } else {
        const isHost = tableSnapshot.hostSessionId && seat.sessionId === tableSnapshot.hostSessionId;
        tags.push(`<span class="mini-tag">${isHost || index === 0 ? 'Host' : 'Guest'}</span>`);
      }
      if (!ai && seat.sessionId === you?.sessionId && !seat.reserved) {
        tags.push('<span class="mini-tag mini-tag-you">You</span>');
      }
      if (seat.reserved) tags.push('<span class="mini-tag mini-tag-reserved">Reserved</span>');
      const avatar = seatPortrait(seat, {
        size: 30,
        className: 'drawer-avatar',
        state: seat.reserved ? 'joining' : 'idle'
      });
      return `<li class="drawer-person euchre-drawer-person${ai ? ' is-ai' : ''}">${avatar}<span class="person-info"><strong>${esc(seat.nickname || 'Player')}</strong><span class="drawer-tags">${tags.join('')}</span></span></li>`;
    });
    const spectators = Array.isArray(tableSnapshot.spectators) ? tableSnapshot.spectators : [];
    const spectatorsHtml = spectators.length
      ? spectators
          .map(
            (s) =>
              `<li class="drawer-person">${seatPortrait(s, { size: 30, className: 'drawer-avatar spectator-avatar' })}<span class="person-info"><strong>${esc(s.nickname || 'Spectator')}</strong>${s.sessionId === you?.sessionId ? '<span class="mini-tag mini-tag-you">You</span>' : ''}</span></li>`
          )
          .join('')
      : `<li class="drawer-empty">${tableSnapshot.spectatorCount ? `${tableSnapshot.spectatorCount} watching` : 'No spectators'}</li>`;
    return `
      <div class="drawer-section">
        <h3 class="drawer-heading">Players</h3>
        <ul class="drawer-list">${seats.join('')}</ul>
      </div>
      <div class="drawer-section">
        <h3 class="drawer-heading">Spectators <span class="count-badge">${spectators.length || tableSnapshot.spectatorCount || 0}</span></h3>
        <ul class="drawer-list">${spectatorsHtml}</ul>
      </div>`;
  }

  function openParticipantsDrawer() {
    if (!active || participantsDrawer?.isOpen()) return;
    participantsDrawer = ctx.ui.openDrawer({
      side: 'right',
      title: 'Participants',
      body: participantsMarkup(),
      className: 'participants-drawer euchre-participants-drawer',
      onClose: () => {
        participantsDrawer = null;
      }
    });
    hydratePortraits(participantsDrawer.body);
  }

  function syncParticipantsDrawer() {
    if (participantsDrawer?.isOpen()) {
      participantsDrawer.setBody(participantsMarkup());
      hydratePortraits(participantsDrawer.body);
    }
  }

  /* ------------------------------ Visitor chooser ------------------------- */

  function chooserVisible() {
    return Boolean(
      active &&
        selfRole === ROLES.VISITOR &&
        !closed &&
        !fatal &&
        tableSnapshot &&
        tableSnapshot.status !== TABLE_STATUS.WAITING
    );
  }

  function chooserMarkup() {
    const open = hasOpenSeat();
    const pending = pendingSeatAction !== null;
    return `<div class="chooser-body euchre-chooser-body">
      ${chooserError ? `<p class="chooser-error" role="alert">${esc(chooserError)}</p>` : ''}
      <p class="euchre-chooser-text">${open ? 'An open seat is available at this table.' : 'All four seats are taken. You can watch the table.'}</p>
      <div class="modal-actions">
        ${
          open
            ? `<button type="button" class="btn btn-primary" data-euchre-take-seat data-autofocus ${pending ? 'disabled' : ''}>${pendingSeatAction === 'join' ? 'Taking seat…' : 'Take open seat'}</button>`
            : ''
        }
        <button type="button" class="btn btn-secondary" data-euchre-watch ${pending ? 'disabled' : ''} ${!open ? 'data-autofocus' : ''}>${pendingSeatAction === 'watch' ? 'Watching…' : 'Watch'}</button>
      </div>
    </div>`;
  }

  function syncChooser() {
    if (!chooserVisible()) {
      if (chooserModal?.isOpen()) {
        const modal = chooserModal;
        chooserModal = null;
        modal.close({ immediate: true });
      }
      chooserModal = null;
      return;
    }
    const title = hasOpenSeat() ? 'Open seat' : 'Seats full';
    if (!chooserModal?.isOpen()) {
      chooserModal = ctx.ui.openModal({
        title,
        dismissible: false,
        backdropClose: false,
        className: 'chooser-modal euchre-chooser-modal',
        ariaLabel: 'Join or watch this Euchre table',
        body: chooserMarkup(),
        onClose: () => {
          chooserModal = null;
        }
      });
      chooserModal.panel.addEventListener('click', (event) => {
        if (event.target.closest('[data-euchre-take-seat]')) handleTakeSeat();
        else if (event.target.closest('[data-euchre-watch]')) handleWatch();
      });
    } else {
      chooserModal.setTitle(title);
      chooserModal.setBody(chooserMarkup());
    }
  }

  /* ------------------------------ Results modal --------------------------- */

  function resultTeamMembersHtml(team, winner) {
    const indices = team === 0 ? [0, 2] : [1, 3];
    const people = indices
      .map((index) => {
        const seat = seatAt(index);
        if (!seat || seat.reserved) {
          return `<span class="result-member is-open"><span class="result-member-name">${esc(POSITIONS[index])} open</span></span>`;
        }
        const motion =
          winner === 0 || winner === 1 ? (winner === team ? 'win' : 'loss') : 'idle';
        return `<span class="result-member">${seatPortrait(seat, { size: 34, className: 'result-member-avatar', state: motion })}<span class="result-member-name">${esc(seat.nickname || seatName(index))}</span></span>`;
      })
      .join('');
    return `<span class="euchre-result-team-members">${people}</span>`;
  }

  function maybeRecordResult() {
    if (!tableSnapshot || !view || mySeat === null || selfRole === ROLES.VISITOR) return;
    if (!isFinished()) return;
    const aiSeats = [0, 1, 2, 3]
      .map((i) => seatAt(i))
      .filter((s) => s && !s.reserved && isAiSeat(s));
    if (aiSeats.length !== 1) return;
    const opponent = aiSeats[0];
    const opponentId =
      opponent.opponentId ||
      (typeof opponent.sessionId === 'string' && opponent.sessionId.startsWith('ai:')
        ? opponent.sessionId.slice(3)
        : '') ||
      opponent.sessionId;
    if (!opponentId) return;
    const winner = winningTeam();
    if (winner !== 0 && winner !== 1) return;
    const outcome = winner === mySeat % 2 ? 'win' : 'loss';
    const key = currentResultsKey();
    if (!key) return;
    recordResult(GAME, opponentId, outcome, {
      matchKey: `${tableId || 'euchre'}:${key}`
    });
  }

  function resultsMarkup() {
    const v = view || {};
    const scores = Array.isArray(v.scores) ? v.scores : [0, 0];
    const winner =
      v.winner === 0 || v.winner === 1
        ? v.winner
        : (scores[0] ?? 0) === (scores[1] ?? 0)
          ? null
          : (scores[0] ?? 0) > (scores[1] ?? 0)
            ? 0
            : 1;
    let title = 'Match complete';
    if (winner !== null) {
      if (mySeat !== null) title = winner === mySeat % 2 ? 'You win!' : 'You lose';
      else title = `${teamName(winner)} win!`;
    }
    const detail = v.lastHand ? lastHandParts(v.lastHand).text : 'Final scores';
    const scoreRows = [0, 1]
      .map((team) => {
        const score = Number.isFinite(scores[team]) ? scores[team] : 0;
        return `<div class="euchre-result-team is-team-${team}${winner === team ? ' is-winner' : ''}" data-team="${team}">
          <span class="euchre-result-team-name">${esc(teamName(team))}${resultTeamMembersHtml(team, winner)}</span>
          <strong class="euchre-result-score">${score}</strong>
        </div>`;
      })
      .join('');
    const actions = amHost()
      ? `<button type="button" class="btn btn-primary" data-euchre-rematch ${rematchPending ? 'disabled' : ''} data-autofocus>${rematchPending ? 'Starting…' : 'Rematch'}</button>
         <button type="button" class="btn btn-secondary" data-euchre-results-close>View board</button>`
      : `<button type="button" class="btn btn-secondary" data-euchre-results-close data-autofocus>View board</button>`;
    const wait = !amHost()
      ? `<p class="results-wait">${mySeat !== null ? 'Waiting for the host to start a rematch' : 'Waiting for the host'}</p>`
      : '';
    return `<div class="results-body euchre-results-body">
      <h3 class="results-title" id="results-title">${esc(title)}</h3>
      <div class="euchre-results-scores" aria-label="Final score">${scoreRows}</div>
      <p class="results-detail">${esc(detail)}</p>
      <div class="results-actions">${actions}</div>
      ${wait}
    </div>`;
  }

  function syncResultsModal() {
    const key = currentResultsKey();
    const visible = Boolean(
      active &&
        !closed &&
        !fatal &&
        key &&
        selfRole !== ROLES.VISITOR &&
        resultsDismissedKey !== key
    );
    if (!visible) {
      if (resultsModal?.isOpen()) {
        const modal = resultsModal;
        resultsModal = null;
        resultsOpenKey = '';
        modal.close({ immediate: true });
      } else {
        resultsOpenKey = '';
      }
      return;
    }
    if (resultsModal?.isOpen()) {
      resultsOpenKey = key;
      resultsModal.setBody(resultsMarkup());
      hydratePortraits(resultsModal.panel);
      return;
    }
    resultsOpenKey = key;
    resultsModal = ctx.ui.openModal({
      title: '',
      body: resultsMarkup(),
      className: 'results-modal euchre-results-modal',
      layerClass: 'results-layer',
      dismissible: true,
      backdropClose: true,
      ariaLabel: 'Match results',
      onClose: () => {
        const openKey = resultsOpenKey;
        resultsModal = null;
        resultsOpenKey = '';
        if (openKey && openKey === currentResultsKey()) {
          resultsDismissedKey = openKey;
        }
        if (active) renderActionBar();
      }
    });
    hydratePortraits(resultsModal.panel);
    resultsModal.panel.addEventListener('click', (event) => {
      if (event.target.closest('[data-euchre-rematch]')) handleRematch();
      else if (event.target.closest('[data-euchre-results-close]')) resultsModal?.close();
    });
  }

  function handleRematch() {
    if (!active || closed || fatal || leaving || !tableSnapshot || rematchPending) return;
    if (!amHost() || !isFinished()) return;
    rematchPending = true;
    clearTimeout(rematchTimer);
    syncResultsModal();
    renderActionBar();
    if (!ctx.wire.sendTable({ type: MSG.REMATCH })) {
      rematchPending = false;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      if (active) syncResultsModal();
      return;
    }
    rematchTimer = window.setTimeout(() => {
      if (!rematchPending) return;
      rematchPending = false;
      if (active && !closed && !fatal) syncResultsModal();
    }, TIMEOUTS.rematch);
  }

  /* ------------------------------- Action bar ----------------------------- */

  function renderActionBar() {
    if (!active) return;
    if (fatal || closed) {
      ctx.shell.clearActions();
      return;
    }
    const key = currentResultsKey();
    const showResults = Boolean(key && resultsDismissedKey === key);
    const leaveAction = {
      id: 'leave',
      label: 'Leave',
      icon: 'leave',
      title: 'Leave table',
      onClick: requestLeave
    };
    const center = [
      {
        id: 'share',
        label: 'Share',
        icon: 'share',
        title: 'Share table link and QR code',
        onClick: openShareModal
      }
    ];
    if (showResults) {
      center.push({
        id: 'results',
        label: 'Results',
        variant: 'primary',
        title: 'Show match results',
        onClick: () => {
          resultsDismissedKey = '';
          resultsOpenKey = '';
          syncResultsModal();
          renderActionBar();
        }
      });
    }
    center.push({
      id: 'rules',
      label: 'Rules',
      icon: 'book',
      title: `How to play ${GAMES[GAME]?.name || 'Euchre'}`,
      onClick: () => openRulesFor(ctx, GAME)
    });
    const seats = Array.isArray(tableSnapshot?.seats) ? tableSnapshot.seats : [];
    const occupied = Number.isFinite(tableSnapshot?.occupied)
      ? tableSnapshot.occupied
      : seats.filter((seat) => seat && !seat.reserved).length;
    const participantCount = occupied + (tableSnapshot?.spectatorCount || 0);
    ctx.shell.setActions({
      left: [leaveAction],
      center,
      right: [
        {
          id: 'participants',
          label: 'Players',
          icon: 'users',
          title: 'Players and spectators',
          badge: tableSnapshot ? String(participantCount) : null,
          onClick: openParticipantsDrawer
        }
      ]
    });
  }

  async function requestLeave() {
    if (closed || fatal) return;
    const ok = await confirmLeave();
    if (!ok) return;
    ctx.navigate({ view: 'lobby', game: GAME }, { skipGuard: true });
  }

  /* --------------------------------- Render -------------------------------- */

  function euchreSoundActionKey(v) {
    if (!v) return '';
    const plays = Array.isArray(v.trick?.plays) ? v.trick.plays.length : 0;
    const lastPlays = Array.isArray(v.lastTrick?.plays) ? v.lastTrick.plays.length : 0;
    const passed = Array.isArray(v.bidding?.passed) ? v.bidding.passed.length : 0;
    const scores = Array.isArray(v.scores) ? `${v.scores[0] ?? 0}-${v.scores[1] ?? 0}` : '';
    return `${v.handNumber ?? ''}:${v.phase ?? ''}:${v.turn ?? ''}:${plays}:${lastPlays}:${passed}:${scores}`;
  }

  function maybePlayGameSounds() {
    if (!tableSnapshot || !view) return;
    const finished = isFinished();
    const finishedKey = finished ? currentResultsKey() : '';
    const actionKey = euchreSoundActionKey(view);
    if (!soundBaselineSet) {
      soundBaselineSet = true;
      soundFinishedKey = finished ? finishedKey : '';
      soundWasFinished = finished;
      soundActionKeyPrev = actionKey;
      return;
    }
    if (finished) {
      if (finishedKey && finishedKey !== soundFinishedKey) {
        const winner = winningTeam();
        let sound = 'notify';
        if (winner === 0 || winner === 1) {
          sound = mySeat !== null ? (winner === mySeat % 2 ? 'win' : 'lose') : 'notify';
        }
        playSound(sound);
      }
      soundFinishedKey = finishedKey;
      soundWasFinished = true;
      soundActionKeyPrev = actionKey;
      return;
    }
    if (soundWasFinished) {
      // A rematch/reset moves from finished back to a fresh playing state;
      // establish the new baseline without emitting a stray move cue.
      soundWasFinished = false;
      soundFinishedKey = '';
      soundActionKeyPrev = actionKey;
      return;
    }
    if (soundActionKeyPrev && actionKey !== soundActionKeyPrev) {
      playSound('move');
    }
    soundActionKeyPrev = actionKey;
  }

  function render() {
    if (!active) return;
    maybePlayGameSounds();
    appEl.innerHTML = buildMarkup();
    hydratePortraits(appEl);
    maybeRecordResult();
    syncParticipantsDrawer();
    syncChooser();
    syncResultsModal();
    renderActionBar();
  }

  /* ------------------------------- Actions -------------------------------- */

  function submitEuchreAction(action) {
    if (!active || closed || fatal || leaving || !tableSnapshot || !view || mySeat === null) {
      return;
    }
    if (actionPending || !viewerCanAct()) return;
    const legal = legalActions();
    if (!legal.some((a) => stableStringify(a) === stableStringify(action))) return;
    actionPending = true;
    clearTimeout(actionTimer);
    render();
    if (!ctx.wire.sendTable({ type: MSG.ACTION, action })) {
      actionPending = false;
      ctx.ui.toast('Still connecting — move not sent.', { tone: 'error' });
      if (active && !closed && !fatal) render();
      return;
    }
    actionTimer = window.setTimeout(() => {
      if (!actionPending) return;
      actionPending = false;
      if (active && !closed && !fatal) render();
    }, TIMEOUTS.action);
  }

  function scheduleSeatTimeout() {
    clearTimeout(seatTimer);
    seatTimer = window.setTimeout(() => {
      if (!pendingSeatAction) return;
      pendingSeatAction = null;
      if (active && !closed && !fatal) {
        syncChooser();
        render();
      }
    }, TIMEOUTS.seat);
  }

  function sendSeatRequest(kind) {
    if (!active || closed || fatal || leaving || !tableSnapshot || !you) return;
    if (selfRole !== ROLES.VISITOR || pendingSeatAction) return;
    if (kind === 'join' && !hasOpenSeat()) {
      chooserError = 'Seats full.';
      syncChooser();
      if (tableSnapshot.status === TABLE_STATUS.WAITING && active) render();
      return;
    }
    chooserError = '';
    pendingSeatAction = kind;
    const type = kind === 'join' ? MSG.TAKE_SEAT : MSG.WATCH;
    if (!ctx.wire.sendTable({ type })) {
      pendingSeatAction = null;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    scheduleSeatTimeout();
    render();
  }

  function handleTakeSeat() {
    sendSeatRequest('join');
  }

  function handleWatch() {
    sendSeatRequest('watch');
  }

  function maybeAutoJoinOrWatch() {
    if (selfRole !== ROLES.VISITOR || !tableSnapshot) return;
    if (requestedMode === 'watch' && !autoWatchSent) {
      autoWatchSent = true;
      pendingSeatAction = 'watch';
      if (!ctx.wire.sendTable({ type: MSG.WATCH })) {
        pendingSeatAction = null;
      } else {
        scheduleSeatTimeout();
      }
      return;
    }
    if (requestedMode === 'join' && !autoJoinSent) {
      autoJoinSent = true;
      if (hasOpenSeat()) {
        pendingSeatAction = 'join';
        if (!ctx.wire.sendTable({ type: MSG.TAKE_SEAT })) {
          pendingSeatAction = null;
        } else {
          scheduleSeatTimeout();
        }
      } else {
        chooserError = 'Seats full.';
      }
    }
  }

  /* --------------------------- Native DOM listeners ----------------------- */

  appEl.addEventListener('click', (event) => {
    if (!active || closed || fatal || leaving) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest('[data-euchre-take-seat]')) {
      handleTakeSeat();
      return;
    }
    if (target.closest('[data-euchre-watch]')) {
      handleWatch();
      return;
    }
    if (target.closest('[data-euchre-wait-share]')) {
      openShareModal();
      return;
    }

    const handBtn = target.closest('[data-euchre-hand-card]');
    if (handBtn && !handBtn.disabled) {
      const card = handBtn.getAttribute('data-card');
      const mode = handBtn.getAttribute('data-mode');
      const action = mode === 'discard' ? findDiscardAction(card) : findPlayAction(card);
      if (action) submitEuchreAction(action);
      return;
    }

    const orderBtn = target.closest('[data-euchre-order-up]');
    if (orderBtn && !orderBtn.disabled) {
      const action = pickBidAction('orderUp');
      if (action) submitEuchreAction(action);
      return;
    }

    const passBtn = target.closest('[data-euchre-pass]');
    if (passBtn && !passBtn.disabled) {
      const action = pickBidAction('pass');
      if (action) submitEuchreAction(action);
      return;
    }

    const trumpBtn = target.closest('[data-euchre-name-trump]');
    if (trumpBtn && !trumpBtn.disabled) {
      const suit = trumpBtn.getAttribute('data-euchre-name-trump');
      const action = pickBidAction('nameTrump', suit);
      if (action) submitEuchreAction(action);
    }
  });

  appEl.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.matches('[data-euchre-alone]')) {
      aloneSelected = target.checked;
    }
  });

  /* ----------------------------- Status overlays -------------------------- */

  function clearConnectionStatus() {
    if (connectionStatus) {
      const handle = connectionStatus;
      connectionStatus = null;
      handle.close({ immediate: true });
    }
  }

  function goLobby() {
    leaving = true;
    leavingSent = true;
    ctx.navigate({ view: 'lobby', game: GAME }, { skipGuard: true });
  }

  function showConnectionInterrupted() {
    if (connectionStatus) return;
    connectionStatus = ctx.ui.showStatus({
      id: 'euchre-connection',
      title: 'Connection lost',
      message: 'Could not reach this table.',
      actions: [
        {
          label: 'Retry',
          variant: 'primary',
          onClick: () => {
            if (connectionStatus) {
              connectionStatus.update({
                title: 'Reconnecting…',
                message: 'Trying to reconnect to this table.',
                actions: [
                  {
                    label: 'Retry',
                    variant: 'primary',
                    onClick: () => ctx.wire.reconnectTable()
                  },
                  {
                    label: 'Back to lobby',
                    onClick: goLobby
                  }
                ]
              });
            }
            reconnecting = true;
            ctx.wire.reconnectTable();
          }
        },
        {
          label: 'Back to lobby',
          onClick: goLobby
        }
      ]
    });
  }

  function showFatal(title, message) {
    fatal = true;
    clearTimeout(actionTimer);
    clearTimeout(seatTimer);
    clearTimeout(rematchTimer);
    closeViewModals();
    clearConnectionStatus();
    ctx.shell.clearActions();
    ctx.ui.showStatus({
      id: 'euchre-fatal',
      title,
      message,
      actions: [
        {
          label: 'Back to lobby',
          variant: 'primary',
          onClick: () =>
            ctx.navigate(
              { view: 'lobby', game: isGameId(GAME) ? GAME : null },
              { skipGuard: true }
            )
        },
        {
          label: 'Games',
          onClick: () => ctx.navigate({ view: 'home' }, { skipGuard: true })
        }
      ]
    });
  }

  function showClosed(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(actionTimer);
    clearTimeout(seatTimer);
    clearTimeout(rematchTimer);
    closeViewModals();
    clearConnectionStatus();
    ctx.shell.clearActions();
    let title = 'Table closed';
    let message = 'This table closed.';
    if (reason === CLOSE_REASONS.HOST_LEFT) {
      title = 'Table closed';
      message = 'The host left, so this table closed.';
    } else if (reason === 'disconnected') {
      title = 'Disconnected';
      message = 'Connection lost.';
    }
    ctx.ui.showStatus({
      id: 'euchre-closed',
      title,
      message,
      actions: [
        {
          label: 'Back to lobby',
          variant: 'primary',
          onClick: () => ctx.navigate({ view: 'lobby', game: GAME }, { skipGuard: true })
        }
      ]
    });
  }

  function closeViewModals() {
    if (chooserModal?.isOpen()) chooserModal.close({ immediate: true });
    chooserModal = null;
    if (shareModal?.isOpen()) shareModal.close({ immediate: true });
    shareModal = null;
    if (resultsModal?.isOpen()) {
      resultsOpenKey = '';
      resultsModal.close({ immediate: true });
    }
    resultsModal = null;
    resultsOpenKey = '';
    if (participantsDrawer?.isOpen()) participantsDrawer.close({ immediate: true });
    participantsDrawer = null;
  }

  /* ------------------------------- Messages ------------------------------- */

  function handleEuchreState(msg) {
    if (!active || closed || fatal || leaving) return;
    const nextTable = msg.table;
    const nextYou = msg.you;
    if (!nextTable || typeof nextTable !== 'object' || !nextYou || typeof nextYou !== 'object') return;
    if (!ROLE_SET.has(nextYou.role)) return;
    const nextView = msg.view && typeof msg.view === 'object' ? msg.view : null;

    tableSnapshot = nextTable;
    view = nextView;
    you = nextYou;
    selfRole = nextYou.role;
    mySeat = computeMySeat({ table: nextTable, view: nextView, you: nextYou });

    clearConnectionStatus();
    reconnecting = false;
    clearTimeout(actionTimer);
    actionPending = false;
    clearTimeout(seatTimer);
    pendingSeatAction = null;
    chooserError = '';
    clearTimeout(rematchTimer);
    rematchPending = false;

    const finished = isFinished();
    if (!finished) {
      resultsDismissedKey = '';
      resultsOpenKey = '';
    }

    if (nextView) {
      if (nextView.upCard) {
        trackedUpCard = nextView.upCard;
        trackedUpSuit = suitOf(nextView.upCard);
        trackedUpHandNumber = nextView.handNumber;
      } else if (trackedUpHandNumber !== nextView.handNumber) {
        trackedUpCard = null;
        trackedUpSuit = null;
        trackedUpHandNumber = null;
      }

      if (aloneHandNumber !== nextView.handNumber) {
        aloneHandNumber = nextView.handNumber;
        aloneSelected = false;
      }
      if (nextView.bidding?.round === 2 && !trackedUpSuit) {
        const turned =
          nextView.turnedDownSuit || nextView.turnedSuit || nextView.bidding?.turnedDownSuit || null;
        if (turned && SUITS[turned]) {
          trackedUpSuit = turned;
          trackedUpHandNumber = nextView.handNumber;
        }
      }
    }

    maybeAutoJoinOrWatch();

    const number = nextTable.number;
    ctx.shell.setContextTitle(number != null ? `Euchre · Table ${number}` : 'Euchre');
    document.title =
      number != null ? `Euchre · Table ${number} — Lodalite` : 'Euchre — Lodalite';

    render();
  }

  function handleServerError(msg) {
    if (!active) return;
    const code = typeof msg.code === 'string' ? msg.code : '';
    const message =
      typeof msg.message === 'string' && msg.message.trim()
        ? msg.message.trim()
        : 'Something went wrong.';
    if (code === ERRORS.TABLE_NOT_FOUND) {
      showFatal('Table not found', 'This table does not exist or has closed.');
      return;
    }
    if (code === ERRORS.TABLE_CLOSED) {
      showClosed(CLOSE_REASONS.TABLE_CLOSED);
      return;
    }
    if (
      code === ERRORS.INVALID_GAME ||
      code === ERRORS.INVALID_SESSION ||
      code === ERRORS.INVALID_NAME ||
      (code === ERRORS.BAD_REQUEST && !tableSnapshot)
    ) {
      showFatal('Cannot open table', message);
      return;
    }
    if (
      code === ERRORS.SEAT_UNAVAILABLE ||
      code === ERRORS.ALREADY_SEATED ||
      code === ERRORS.NOT_INVITED
    ) {
      pendingSeatAction = null;
      clearTimeout(seatTimer);
      if (selfRole === ROLES.VISITOR) {
        chooserError = code === ERRORS.SEAT_UNAVAILABLE ? 'Seat unavailable.' : message;
      }
      ctx.ui.toast(chooserError || message, { tone: 'error' });
      if (tableSnapshot) {
        syncChooser();
        render();
        ctx.wire.sendTable({ type: MSG.RESYNC });
      }
      return;
    }
    if (code === ERRORS.NOT_HOST) {
      rematchPending = false;
      clearTimeout(rematchTimer);
    }
    clearTimeout(actionTimer);
    actionPending = false;
    if (tableSnapshot && active && !closed && !fatal) {
      syncChooser();
      syncResultsModal();
      renderActionBar();
      appEl.innerHTML = buildMarkup();
    }
    ctx.ui.toast(message, { tone: 'error' });
  }

  function handleMessage(msg) {
    if (!active || !msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case MSG.STATE:
        handleEuchreState(msg);
        break;
      case MSG.ERROR:
        handleServerError(msg);
        break;
      case MSG.CLOSED:
        showClosed(
          msg.reason === CLOSE_REASONS.HOST_LEFT
            ? CLOSE_REASONS.HOST_LEFT
            : CLOSE_REASONS.TABLE_CLOSED
        );
        break;
      case MSG.NOTICE:
        ctx.ui.toast(msg.message || '', { tone: msg.level === 'error' ? 'error' : 'info' });
        break;
      default:
        break;
    }
  }

  function handleSocketClose(event, wasManual) {
    if (!active || leaving || wasManual || closed || fatal) return;
    const raw = (event && typeof event.reason === 'string' ? event.reason : '').toLowerCase();
    if (raw.includes(CLOSE_REASONS.HOST_LEFT)) {
      showClosed(CLOSE_REASONS.HOST_LEFT);
      return;
    }
    if (raw.includes(CLOSE_REASONS.TABLE_CLOSED) || raw.includes('closed')) {
      showClosed(CLOSE_REASONS.TABLE_CLOSED);
      return;
    }
    if (raw.includes('not_found') || raw.includes('not found')) {
      showFatal('Table not found', 'This table does not exist or has closed.');
      return;
    }
    showConnectionInterrupted();
  }

  /* ------------------------------- Lifecycle ------------------------------ */

  function connectTable() {
    const { sessionId, nickname, avatarRecipe, playerId } = ctx.getIdentity();
    ctx.wire.connectTable({
      game: GAME,
      tableId,
      mode: requestedMode,
      session: sessionId,
      name: nickname,
      avatar: serializeAvatarForWire(avatarRecipe),
      playerId,
      handlers: {
        onOpen() {
          if (!active) return;
          if (reconnecting) reconnecting = false;
        },
        onClose: handleSocketClose,
        onMessage: handleMessage
      }
    });
  }

  function activate(route) {
    active = true;
    tableId = route?.tableId || null;
    requestedMode = route?.mode || 'visitor';

    closed = false;
    fatal = false;
    leaving = false;
    leavingSent = false;
    tableSnapshot = null;
    view = null;
    you = null;
    selfRole = null;
    mySeat = null;

    actionPending = false;
    clearTimeout(actionTimer);
    clearTimeout(seatTimer);
    clearTimeout(rematchTimer);
    actionTimer = null;
    seatTimer = null;
    rematchTimer = null;
    rematchPending = false;

    pendingSeatAction = null;
    chooserError = '';
    autoWatchSent = false;
    autoJoinSent = false;

    aloneSelected = false;
    aloneHandNumber = null;
    trackedUpCard = null;
    trackedUpSuit = null;
    trackedUpHandNumber = null;

    chooserModal = null;
    shareModal = null;
    participantsDrawer = null;
    resultsModal = null;
    resultsOpenKey = '';
    resultsDismissedKey = '';
    connectionStatus = null;
    reconnecting = false;
    soundBaselineSet = false;
    soundFinishedKey = '';
    soundWasFinished = false;
    soundActionKeyPrev = '';

    const valid =
      isGameId(GAME) &&
      typeof tableId === 'string' &&
      tableId.length > 0 &&
      tableId.length <= 128 &&
      (!route?.game || route.game === GAME);

    if (!valid) {
      active = false;
      appEl.innerHTML = '';
      ctx.shell.setContextTitle('Euchre');
      ctx.shell.clearActions();
      ctx.ui.showStatus({
        id: 'euchre-fatal',
        title: 'Table not found',
        message: 'This table link is invalid.',
        actions: [
          {
            label: 'Back to lobby',
            variant: 'primary',
            onClick: () => ctx.navigate({ view: 'lobby', game: GAME }, { skipGuard: true })
          },
          {
            label: 'Games',
            onClick: () => ctx.navigate({ view: 'home' }, { skipGuard: true })
          }
        ]
      });
      return;
    }

    document.title = 'Euchre — Lodalite';
    ctx.shell.setContextTitle(GAMES[GAME]?.name || 'Euchre');
    render();
    connectTable();
  }

  async function confirmLeave() {
    if (closed || fatal) return true;
    if (leaving) return false;
    const message =
      amHost()
        ? 'Leaving closes the table for everyone.'
        : mySeat !== null
          ? 'An AI opponent will take over your seat.'
          : 'You will stop watching this table.';
    const ok = await ctx.ui.confirm({
      title: 'Leave table?',
      message,
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      danger: true
    });
    if (!ok) return false;
    leaving = true;
    leavingSent = true;
    ctx.wire.sendTable({ type: MSG.LEAVE });
    return true;
  }

  function deactivate() {
    active = false;
    soundBaselineSet = false;
    soundFinishedKey = '';
    soundWasFinished = false;
    soundActionKeyPrev = '';
    clearTimeout(actionTimer);
    clearTimeout(seatTimer);
    clearTimeout(rematchTimer);
    actionTimer = null;
    seatTimer = null;
    rematchTimer = null;
    clearConnectionStatus();
    closeViewModals();
    ctx.shell.clearActions();

    const entry = ctx.wire.table;
    if (!closed && !fatal && !leavingSent && entry) {
      leavingSent = true;
      ctx.wire.sendTable({ type: MSG.LEAVE });
    }
    const shouldDelay = Boolean(leavingSent && !closed && !fatal && entry);
    if (shouldDelay) {
      window.setTimeout(() => {
        if (ctx.wire.table === entry) ctx.wire.disconnectTable();
      }, 140);
    } else if (entry) {
      ctx.wire.disconnectTable();
    }
  }

  function refreshIdentity() {
    if (!active || closed || fatal) return;
    render();
  }

  return { root, activate, deactivate, confirmLeave, refreshIdentity };
}
