// Table page controller: connects to /ws/table, renders state, and runs the
// authoritative game loop in the host browser. Renderers live in table-render.js.

import { WireSocket } from './wire.js';
import { getIdentity } from './identity.js';
import { tableShareUrl } from './config.js';
import { getEngine } from './games/index.js';
import {
  GAMES,
  ROLES,
  TABLE_IN,
  TABLE_OUT,
  CLOSE_REASONS,
  isGameId
} from '../shared/protocol.js';
import { renderBoard } from './table-render.js';

const SEAT_REQUEST_TIMEOUT_MS = 4000;
const MOVE_REQUEST_TIMEOUT_MS = 3500;
const REMATCH_REQUEST_TIMEOUT_MS = 3500;
const LEAVE_DELAY_MS = 150;
const TOAST_MS = 3600;
const QR_QUIET_ZONE = 4;

const TIC_TAC_TOE = 'tic-tac-toe';
const CHECKERS = 'checkers';

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const backLink = $('backLink');
const gameNameEl = $('gameName');
const tableNumberEl = $('tableNumber');
const loadingPanel = $('loadingPanel');
const fatalPanel = $('fatalPanel');
const fatalTitle = $('fatalTitle');
const fatalMessage = $('fatalMessage');
const fatalLobbyLink = $('fatalLobbyLink');
const tableContent = $('tableContent');

const roleBanner = $('roleBanner');
const roleIcon = $('roleIcon');
const roleTitle = $('roleTitle');
const roleSub = $('roleSub');

const chooserEl = $('chooser');
const chooserTitle = $('chooserTitle');
const chooserText = $('chooserText');
const chooserErrorEl = $('chooserError');
const joinSeatBtn = $('joinSeatBtn');
const watchBtn = $('watchBtn');

const seat0El = $('seat0');
const seat1El = $('seat1');

const turnBar = $('turnBar');
const turnText = $('turnText');
const boardEl = $('board');
const boardEmptyEl = $('boardEmpty');
const boardEmptyTitle = $('boardEmptyTitle');
const boardEmptyText = $('boardEmptyText');
const hintBar = $('hintBar');
const resultBar = $('resultBar');
const resultTitle = $('resultTitle');
const resultSub = $('resultSub');
const rematchBtn = $('rematchBtn');
const rematchWait = $('rematchWait');

const shareInput = $('shareLink');
const copyBtn = $('copyBtn');
const qrCodeEl = $('qrCode');
const spectatorCountEl = $('spectatorCount');
const roleTextEl = $('roleText');
const youNameEl = $('youName');

const toast = $('toast');
const closedOverlay = $('closedOverlay');
const closedIcon = $('closedIcon');
const closedTitle = $('closedTitle');
const closedMessage = $('closedMessage');
const closedLobbyLink = $('closedLobbyLink');

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------
let gameId = null;
let tableId = '';
let requestedMode = 'visitor';
let engine = null;
let identity = null;
let wire = null;

let tableSnapshot = null;
let self = null;

let connected = false;
let closed = false;
let fatalShown = false;
let leaving = false;

let selectedFrom = null;
let movePending = false;
let movePendingTimer = null;
let rematchPending = false;
let rematchTimer = null;
let seatRequestPending = null; // null | 'join' | 'watch'
let seatRequestTimer = null;

let initInFlight = false;
let pendingInitState = null;
let autoWatchSent = false;
let joinNoticeShown = false;
let chooserError = '';
let keepChooserError = false;

let toastTimer = null;
let copyResetTimer = null;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function lobbyHref() {
  return isGameId(gameId) ? `lobby.html?game=${encodeURIComponent(gameId)}` : 'index.html';
}

function send(message) {
  if (!wire) return false;
  return wire.send(message);
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    const encoded = JSON.stringify(value);
    return encoded === undefined ? 'undefined' : encoded;
  }
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function seatAt(index) {
  const seats = tableSnapshot && Array.isArray(tableSnapshot.seats) ? tableSnapshot.seats : null;
  const seat = seats ? seats[index] : null;
  return seat && typeof seat === 'object' ? seat : null;
}

function seatName(index) {
  const seat = seatAt(index);
  if (seat && seat.nickname) return seat.nickname;
  if (index === 0 && tableSnapshot && tableSnapshot.hostName) return tableSnapshot.hostName;
  return index === 0 ? 'Host' : 'Guest';
}

function seatPieceName(seat) {
  if (gameId === TIC_TAC_TOE) return seat === 0 ? 'X' : 'O';
  return seat === 0 ? 'Gold' : 'Teal';
}

function mySeat() {
  if (!self) return null;
  if (self.role === ROLES.HOST) return 0;
  if (self.role === ROLES.GUEST) return 1;
  return null;
}

function amHost() {
  if (!self || !tableSnapshot) return false;
  return self.role === ROLES.HOST && self.sessionId === tableSnapshot.hostSessionId;
}

function joinableSeat() {
  if (!tableSnapshot || !self) return null;
  const seats = Array.isArray(tableSnapshot.seats) ? tableSnapshot.seats : [null, null];
  for (let i = 0; i < 2; i += 1) {
    const seat = seats[i];
    if (seat && seat.reserved && seat.sessionId === self.sessionId) return i;
  }
  for (let i = 0; i < 2; i += 1) {
    if (!seats[i]) return i;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Toast / overlays
// ---------------------------------------------------------------------------
function showToast(message, level = 'info') {
  if (!message || !toast) return;
  const isError = level === 'error' || level === 'warn';
  toast.textContent = String(message);
  toast.classList.toggle('is-error', isError);
  toast.classList.toggle('is-success', level === 'success');
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, TOAST_MS);
}

function showFatal(title, message) {
  fatalShown = true;
  if (loadingPanel) loadingPanel.hidden = true;
  if (tableContent) tableContent.hidden = true;
  if (fatalTitle) fatalTitle.textContent = title;
  if (fatalMessage) fatalMessage.textContent = message;
  if (fatalLobbyLink) {
    fatalLobbyLink.href = lobbyHref();
    fatalLobbyLink.textContent = isGameId(gameId) ? 'Return to lobby' : 'Back to hub';
  }
  if (fatalPanel) fatalPanel.hidden = false;
  try {
    wire?.close();
  } catch {
    // ignore
  }
}

function showClosedOverlay(reason) {
  closed = true;
  seatRequestPending = null;
  movePending = false;
  clearTimeout(seatRequestTimer);
  clearTimeout(movePendingTimer);
  clearTimeout(rematchTimer);

  let title = 'Table closed';
  let message = 'This table has been closed.';
  if (reason === CLOSE_REASONS.HOST_LEFT) {
    title = 'Table closed';
    message = 'The host left, so this table closed.';
  } else if (reason === 'disconnected') {
    title = 'Disconnected';
    message = 'The connection to this table was lost. It may have closed if the host left.';
  }

  if (closedTitle) closedTitle.textContent = title;
  if (closedMessage) closedMessage.textContent = message;
  if (closedIcon) closedIcon.textContent = '✕';
  if (closedLobbyLink) {
    closedLobbyLink.href = lobbyHref();
    closedLobbyLink.textContent = isGameId(gameId) ? 'Return to lobby' : 'Back to hub';
  }
  if (closedOverlay) closedOverlay.hidden = false;
  if (chooserEl) chooserEl.hidden = true;
  try {
    document.body.classList.add('is-locked');
  } catch {
    // ignore
  }
  try {
    closedLobbyLink?.focus({ preventScroll: true });
  } catch {
    // ignore
  }
  try {
    wire?.close();
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Share link + QR code
// ---------------------------------------------------------------------------
function renderQr(container, text) {
  if (!container) return;
  container.replaceChildren();
  const qrFactory = typeof window !== 'undefined' && typeof window.qrcode === 'function'
    ? window.qrcode
    : null;
  if (!qrFactory) {
    container.classList.add('is-missing');
    container.appendChild(h('span', 't-qr-fallback', 'QR unavailable'));
    return;
  }
  try {
    const qr = qrFactory(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const size = count + QR_QUIET_ZONE * 2;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR code for this table link');
    svg.setAttribute('focusable', 'false');

    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('width', String(size));
    bg.setAttribute('height', String(size));
    bg.setAttribute('fill', '#ffffff');
    svg.appendChild(bg);

    let d = '';
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (qr.isDark(r, c)) d += `M${c + QR_QUIET_ZONE} ${r + QR_QUIET_ZONE}h1v1h-1z`;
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
    container.appendChild(h('span', 't-qr-fallback', 'QR unavailable'));
  }
}

async function copyShareLink() {
  if (!shareInput) return;
  const text = shareInput.value;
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
      shareInput.focus();
      shareInput.select();
      if (typeof shareInput.setSelectionRange === 'function') {
        shareInput.setSelectionRange(0, text.length);
      }
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
  }
  if (ok) {
    copyBtn.textContent = 'Copied!';
    copyBtn.classList.add('is-copied');
    showToast('Share link copied.', 'success');
  } else {
    try {
      shareInput.focus();
      shareInput.select();
    } catch {
      // ignore
    }
    showToast('Couldn’t copy automatically — the link is selected, copy it manually.', 'error');
  }
  clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    copyBtn.textContent = 'Copy';
    copyBtn.classList.remove('is-copied');
  }, 1800);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function renderRoleBanner() {
  if (!roleBanner || !self) return;
  const seat = mySeat();
  const role = self.role;
  roleBanner.classList.remove('is-host', 'is-guest', 'is-spectator', 'is-visitor');
  roleBanner.classList.add(`is-${role}`);

  if (seat !== null) {
    const isHost = role === ROLES.HOST;
    roleIcon.textContent = gameId === TIC_TAC_TOE ? seatPieceName(seat) : '●';
    roleTitle.textContent = `You are playing as ${seatPieceName(seat)} (${isHost ? 'Host' : 'Guest'})`;
    if (gameId === TIC_TAC_TOE) {
      roleSub.textContent = isHost
        ? 'You’re X and move first. Your seat is highlighted below.'
        : 'You’re O. The host opens each round.';
    } else {
      roleSub.textContent = isHost
        ? 'You play Gold from the bottom rows. Gold moves first.'
        : 'You play Teal from the top rows.';
    }
    return;
  }

  if (role === ROLES.SPECTATOR) {
    const count = Number.isFinite(tableSnapshot?.spectatorCount) ? tableSnapshot.spectatorCount : 0;
    roleIcon.textContent = '👁';
    roleTitle.textContent = 'You are watching as a spectator';
    roleSub.textContent = count > 1
      ? `You see the live board, but can’t make moves. ${count} spectators are watching.`
      : 'You see the live board, but can’t make moves. You’re the only spectator right now.';
    return;
  }

  roleIcon.textContent = '?';
  roleTitle.textContent = 'You’re visiting this table';
  roleSub.textContent = 'Take an open seat to play, or watch as a spectator.';
}

function renderChooser() {
  if (!chooserEl) return;
  if (!self || self.role !== ROLES.VISITOR || closed || fatalShown) {
    chooserEl.hidden = true;
    return;
  }
  chooserEl.hidden = false;
  const seatIdx = joinableSeat();
  if (seatIdx !== null) {
    chooserTitle.textContent = tableSnapshot.status === 'playing' ? 'Join the match?' : 'Join this table?';
    chooserText.textContent = `The ${seatPieceName(seatIdx)} side is open. Take it to play, or watch as a spectator.`;
  } else {
    chooserTitle.textContent = 'Seats are full';
    const seats = Array.isArray(tableSnapshot.seats) ? tableSnapshot.seats : [];
    const reservedOther = seats.some((s) => s && s.reserved && s.sessionId !== self.sessionId);
    chooserText.textContent = reservedOther
      ? 'Both seats are taken — one is being held for an invited player. You can watch the match live.'
      : 'Both seats are taken. You can watch the match live.';
  }

  joinSeatBtn.hidden = seatIdx === null;
  joinSeatBtn.disabled = seatIdx === null || seatRequestPending !== null;
  joinSeatBtn.textContent = seatIdx === null
    ? 'Join'
    : seatRequestPending === 'join'
      ? 'Joining…'
      : `Join as ${seatPieceName(seatIdx)}`;
  watchBtn.textContent = seatRequestPending === 'watch'
    ? 'Watching…'
    : seatIdx === null
      ? 'Watch match'
      : 'Just watch';
  watchBtn.disabled = seatRequestPending !== null;

  if (chooserError) {
    chooserErrorEl.textContent = chooserError;
    chooserErrorEl.hidden = false;
  } else {
    chooserErrorEl.textContent = '';
    chooserErrorEl.hidden = true;
  }
}

function seatAriaLabel(index, seat, reserved, isActive, myTurn, isWinner) {
  const parts = [`Player ${index + 1}`, index === 0 ? 'host' : 'guest'];
  if (!seat) parts.push('open seat');
  else if (reserved) parts.push(`invited ${seat.nickname || 'player'}, seat reserved`);
  else parts.push(seat.nickname || 'player');
  parts.push(seatPieceName(index));
  if (isActive) parts.push(myTurn ? 'your turn' : 'active turn');
  if (isWinner) parts.push('winner');
  return parts.join(', ');
}

function renderSeat(container, index) {
  if (!container) return;
  const seat = seatAt(index);
  const reserved = !!(seat && seat.reserved);
  const occupied = !!seat && !reserved;
  const seatIdx = mySeat();
  const mine = mySeat() === index;
  const isMe = !!seat && self && seat.sessionId === self.sessionId;
  const state = tableSnapshot.gameState;
  const isActive =
    !!state && state.status === 'playing' && tableSnapshot.status === 'playing' && state.turn === index;
  const finished =
    tableSnapshot.status === 'finished' || (!!state && state.status === 'finished');
  const isWinner =
    finished && !!state && (state.winner === 0 || state.winner === 1) && state.winner === index;

  container.className = 't-seat';
  if (!seat) container.classList.add('is-open');
  if (reserved) container.classList.add('is-reserved');
  if (mine || (isMe && occupied)) container.classList.add('is-me');
  if (isActive) container.classList.add('is-active');
  if (isWinner) container.classList.add('is-winner');
  container.replaceChildren();

  const head = h('div', 't-seat-head');
  const dot = h('span', `t-seat-dot seat-${index}`);
  dot.setAttribute('aria-hidden', 'true');
  head.appendChild(dot);
  head.appendChild(h('span', 't-seat-slot', `Player ${index + 1}`));
  if (isMe) head.appendChild(h('span', 't-badge t-badge-you', 'You'));
  container.appendChild(head);

  const name = h('div', 't-seat-name');
  if (!seat) {
    name.textContent = 'Open seat';
    name.classList.add('is-muted');
  } else if (reserved) {
    name.textContent = `Invited: ${seat.nickname || 'Player'}`;
  } else {
    name.textContent = seat.nickname || (index === 0 ? tableSnapshot.hostName || 'Host' : 'Guest');
  }
  container.appendChild(name);

  const meta = h('div', 't-seat-meta');
  meta.appendChild(h('span', `t-badge t-badge-piece seat-${index}`, seatPieceName(index)));
  if (index === 0) meta.appendChild(h('span', 't-badge t-badge-role', 'Host'));
  else if (occupied) meta.appendChild(h('span', 't-badge t-badge-role', 'Guest'));
  else if (reserved) meta.appendChild(h('span', 't-badge t-badge-reserved', 'Reserved'));

  if (isActive) {
    const label = mine
      ? 'Your turn'
      : seatIdx !== null
        ? 'Opponent’s turn'
        : 'Playing now';
    meta.appendChild(h('span', 't-badge t-badge-turn', label));
  }
  if (isWinner) meta.appendChild(h('span', 't-badge t-badge-win', 'Winner'));

  if (!seat) {
    meta.appendChild(h(
      'span',
      't-seat-note',
      index === 1 && tableSnapshot.status === 'waiting' ? 'Waiting for a challenger' : 'Empty'
    ));
  } else if (reserved) {
    meta.appendChild(h('span', 't-seat-note', 'Seat held'));
  }
  container.appendChild(meta);
  container.setAttribute(
    'aria-label',
    seatAriaLabel(index, seat, reserved, isActive, isActive && mine, isWinner)
  );
}

function emptyCopy() {
  const seat = mySeat();
  const seat1 = seatAt(1);
  if (tableSnapshot.status === 'waiting') {
    if (seat1 && seat1.reserved) {
      return {
        title: `Waiting for ${seat1.nickname || 'your invitee'} to join`,
        text: seat === 0
          ? 'Their seat is reserved. Share the table link or QR code below to get started.'
          : 'The host has reserved a seat for an invited player.'
      };
    }
    return seat === 0
      ? {
          title: 'Waiting for an opponent',
          text: 'Share the link or QR code below so someone can take the open seat.'
        }
      : {
          title: 'Waiting for an opponent',
          text: 'The host is waiting for someone to join this table.'
        };
  }
  if (tableSnapshot.status === 'playing') {
    if (seat === 0) {
      return { title: 'Setting up the board…', text: 'Your game will appear here in a moment.' };
    }
    return {
      title: 'Waiting for host to start',
      text: 'The board will appear as soon as the host sets up the game.'
    };
  }
  if (tableSnapshot.status === 'finished') {
    return { title: 'Round complete', text: 'Waiting for the next round to begin.' };
  }
  return { title: 'Waiting for the game', text: 'The board will appear here when play begins.' };
}

function updateTurnBar(state, seat, finishing) {
  turnBar.classList.remove('is-idle', 'is-my-turn', 'is-turn-host', 'is-turn-guest', 'is-finished');
  let text = '';
  let idle = false;

  if (!state) {
    idle = true;
    if (tableSnapshot.status === 'waiting') {
      text = seat === 0 ? 'Waiting for an opponent to join' : 'Waiting for players to be seated';
    } else if (tableSnapshot.status === 'playing') {
      text = seat === 0 ? 'Starting the game…' : 'Waiting for the host to start';
    } else {
      text = 'Round complete';
    }
  } else if (finishing) {
    turnBar.classList.add('is-finished');
    text = 'Round finished';
  } else {
    const turnSeat = state.turn === 1 ? 1 : 0;
    const piece = seatPieceName(turnSeat);
    turnBar.classList.add(turnSeat === 0 ? 'is-turn-host' : 'is-turn-guest');
    if (seat === turnSeat) {
      turnBar.classList.add('is-my-turn');
      text = gameId === TIC_TAC_TOE ? `Your turn — play ${piece}` : `Your turn — move ${piece}`;
    } else if (seat !== null) {
      text = `${seatName(turnSeat)}’s turn (${piece})`;
    } else {
      text = `${seatName(turnSeat)}’s turn — ${piece} to move`;
    }
  }
  if (idle) turnBar.classList.add('is-idle');
  turnText.textContent = text;
}

function updateHint(state, seat, playing, interactive, allLegal, effectiveSelected) {
  let text = '';
  if (movePending) {
    text = 'Sending move…';
  } else if (playing && gameId === CHECKERS && Array.isArray(state.mustContinueFrom)) {
    text = seat !== null && state.turn === seat
      ? 'Continue jumping — move the same piece again.'
      : 'Continue jumping with the same piece.';
  } else if (interactive && gameId === CHECKERS) {
    if (effectiveSelected) {
      const dests = allLegal.filter(
        (m) => m && Array.isArray(m.from) && m.from[0] === effectiveSelected[0] && m.from[1] === effectiveSelected[1]
      );
      const anyJump = dests.some(
        (m) => Array.isArray(m.to) && Math.abs(m.to[0] - effectiveSelected[0]) === 2
      );
      text = anyJump ? 'Tap a highlighted square to jump.' : 'Tap a highlighted square to move.';
    } else if (allLegal.length > 0) {
      const allJumps = allLegal.every(
        (m) => m && Array.isArray(m.from) && Array.isArray(m.to) && Math.abs(m.to[0] - m.from[0]) === 2
      );
      text = allJumps
        ? 'Captures are mandatory — choose a piece that can jump.'
        : 'Tap one of your pieces to see its moves.';
    }
  } else if (interactive && gameId === TIC_TAC_TOE) {
    text = `Tap an empty square to place ${seatPieceName(seat)}.`;
  }

  hintBar.hidden = !text;
  hintBar.textContent = text;
}

function updateResult(state, seat) {
  const finished = tableSnapshot.status === 'finished' || (!!state && state.status === 'finished');
  if (!finished || !state) {
    resultBar.hidden = true;
    resultBar.className = 't-result';
    rematchBtn.hidden = true;
    rematchWait.hidden = true;
    return;
  }

  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const round = Number.isFinite(state.round) ? state.round : 1;
  resultBar.hidden = false;
  resultBar.className = 't-result';

  if (winner === null) {
    resultBar.classList.add('is-draw');
    resultTitle.textContent = 'It’s a draw!';
    resultSub.textContent = `Round ${round} ended level.`;
  } else {
    const winnerName = seatName(winner);
    const piece = seatPieceName(winner);
    if (seat !== null) {
      const won = winner === seat;
      resultBar.classList.add(won ? 'is-win' : 'is-lose');
      resultTitle.textContent = won ? 'You win!' : 'You lose';
      resultSub.textContent = won
        ? `${winnerName} takes round ${round} as ${piece}.`
        : `${winnerName} wins round ${round} as ${piece}.`;
    } else {
      resultBar.classList.add('is-neutral');
      resultTitle.textContent = `${winnerName} wins!`;
      resultSub.textContent = `Round ${round} goes to ${piece}.`;
    }
  }

  const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
  const voteSet = new Set(votes);

  if (seat !== null) {
    const otherSeat = 1 - seat;
    const other = seatAt(otherSeat);
    const otherName = seatName(otherSeat);
    const otherVoted = !!other && !other.reserved && voteSet.has(other.sessionId);
    const iVoted = voteSet.has(self.sessionId);

    rematchBtn.hidden = false;
    rematchBtn.disabled = iVoted || rematchPending;
    rematchBtn.textContent = rematchPending && !iVoted
      ? 'Sending…'
      : iVoted
        ? 'Rematch requested'
        : 'Rematch';

    let waitText = '';
    if (iVoted && otherVoted) waitText = 'Starting the rematch…';
    else if (iVoted) waitText = `Waiting for ${otherName} to accept…`;
    else if (otherVoted) waitText = `${otherName} wants a rematch.`;
    rematchWait.hidden = !waitText;
    rematchWait.textContent = waitText;
  } else {
    rematchBtn.hidden = true;
    rematchWait.hidden = false;
    rematchWait.textContent = votes.length > 0
      ? 'Players are voting on a rematch…'
      : 'Waiting for players to decide on a rematch.';
  }
}

function renderPlay() {
  if (!tableSnapshot || !self || !engine) return;
  const state = tableSnapshot.gameState;
  const seat = mySeat();
  const hasState = !!state && typeof state === 'object';
  const finishing =
    tableSnapshot.status === 'finished' || (hasState && state.status === 'finished');
  const playing = hasState && state.status === 'playing' && tableSnapshot.status === 'playing';

  let allLegal = [];
  if (playing) {
    try {
      const moves = engine.legalMoves(state);
      if (Array.isArray(moves)) allLegal = moves;
    } catch {
      allLegal = [];
    }
  }

  if (gameId === CHECKERS && selectedFrom && playing) {
    const hasSource = allLegal.some(
      (m) => m && Array.isArray(m.from) && m.from[0] === selectedFrom[0] && m.from[1] === selectedFrom[1]
    );
    if (!hasSource) selectedFrom = null;
  }

  const interactive =
    playing && seat !== null && state.turn === seat && !movePending && !closed && !leaving;

  let effectiveSelected = null;
  if (gameId === CHECKERS && interactive) {
    if (selectedFrom) {
      effectiveSelected = selectedFrom;
    } else if (Array.isArray(state.mustContinueFrom)) {
      const forced = state.mustContinueFrom;
      if (
        allLegal.some(
          (m) => m && Array.isArray(m.from) && m.from[0] === forced[0] && m.from[1] === forced[1]
        )
      ) {
        effectiveSelected = forced;
      }
    }
  }

  updateTurnBar(hasState ? state : null, seat, finishing);

  const hasBoard = hasState && state.board != null;
  if (hasBoard) {
    boardEl.hidden = false;
    boardEmptyEl.hidden = true;

    // Preserve keyboard focus across re-renders of the board.
    const active = document.activeElement;
    let focusPos = null;
    if (active && boardEl.contains(active) && active.dataset && active.dataset.row != null) {
      focusPos = [active.dataset.row, active.dataset.col];
    }

    renderBoard(boardEl, gameId, {
      state,
      interactive,
      selectedFrom: effectiveSelected,
      legalMoves: interactive ? allLegal : [],
      mustContinueFrom: state.mustContinueFrom,
      previewMark: seat !== null ? seatPieceName(seat) : '',
      mySeat: seat,
      onSelect: handleSelect,
      onMove: submitMove
    });

    if (focusPos) {
      const target = boardEl.querySelector(
        `.t-chk-sq[data-row="${focusPos[0]}"][data-col="${focusPos[1]}"], .t-ttt-cell[data-row="${focusPos[0]}"][data-col="${focusPos[1]}"]`
      );
      if (target && typeof target.focus === 'function' && !target.disabled) {
        try {
          target.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }
    }
  } else {
    boardEl.hidden = true;
    boardEmptyEl.hidden = false;
    boardEl.replaceChildren();
    const copy = emptyCopy();
    boardEmptyTitle.textContent = copy.title;
    boardEmptyText.textContent = copy.text;
  }

  updateHint(hasState ? state : null, seat, playing, interactive, allLegal, effectiveSelected);
  updateResult(hasState ? state : null, seat);
}

function renderSide() {
  const count = Number.isFinite(tableSnapshot?.spectatorCount) ? tableSnapshot.spectatorCount : 0;
  spectatorCountEl.textContent = String(count);
  const roleNames = {
    [ROLES.HOST]: 'Host',
    [ROLES.GUEST]: 'Guest',
    [ROLES.SPECTATOR]: 'Spectator',
    [ROLES.VISITOR]: 'Visitor'
  };
  roleTextEl.textContent = roleNames[self.role] || 'Visitor';
  youNameEl.textContent = self.nickname || 'You';
}

function render() {
  if (!tableSnapshot || !self) return;
  if (loadingPanel) loadingPanel.hidden = true;
  if (fatalPanel) fatalPanel.hidden = true;
  if (tableContent) tableContent.hidden = false;

  const gameLabel = GAMES[gameId]?.name || engine?.name || 'Table';
  if (tableNumberEl) {
    tableNumberEl.textContent = tableSnapshot.number != null ? `Table ${tableSnapshot.number}` : 'Table';
  }
  document.title = tableSnapshot.number != null
    ? `${gameLabel} · Table ${tableSnapshot.number}`
    : gameLabel;

  renderRoleBanner();
  renderChooser();
  renderSeat(seat0El, 0);
  renderSeat(seat1El, 1);
  renderPlay();
  renderSide();
}

// ---------------------------------------------------------------------------
// Game actions
// ---------------------------------------------------------------------------
function handleSelect(square) {
  if (closed || fatalShown || leaving || !tableSnapshot || !self) return;
  if (mySeat() === null) return;
  const state = tableSnapshot.gameState;
  if (!state || state.status !== 'playing' || tableSnapshot.status !== 'playing') return;
  selectedFrom = Array.isArray(square) && square.length === 2 ? [square[0], square[1]] : null;
  renderPlay();
}

function submitMove(move) {
  if (closed || fatalShown || leaving || !tableSnapshot || !self || !engine) return;
  const state = tableSnapshot.gameState;
  if (!state || state.status !== 'playing' || tableSnapshot.status !== 'playing') return;
  const seat = mySeat();
  if (seat === null || state.turn !== seat) return;
  if (movePending) return;

  let legal;
  try {
    legal = engine.legalMoves(state);
  } catch {
    return;
  }
  if (!Array.isArray(legal)) return;
  const key = stableStringify(move);
  const matched = legal.find((m) => stableStringify(m) === key);
  if (!matched) return;

  if (seat === 0) {
    if (!amHost()) return;
    let next;
    try {
      next = engine.applyMove(state, matched, 0);
    } catch {
      return;
    }
    if (!next || typeof next !== 'object' || next.board == null) return;
    tableSnapshot = {
      ...tableSnapshot,
      gameState: next,
      status: next.status === 'finished' ? 'finished' : 'playing'
    };
    selectedFrom = null;
    render();
    if (!send({ type: TABLE_IN.STATE, state: next })) {
      showToast('Connection lost — your move may not have been saved.', 'error');
    }
    return;
  }

  // Guest: ask the host to apply the move.
  if (self.role !== ROLES.GUEST) return;
  selectedFrom = null;
  movePending = true;
  render();
  const ok = send({ type: TABLE_IN.MOVE_REQUEST, move: matched });
  if (!ok) {
    movePending = false;
    clearTimeout(movePendingTimer);
    showToast('Still connecting — move not sent.', 'error');
    render();
    return;
  }
  clearTimeout(movePendingTimer);
  movePendingTimer = setTimeout(() => {
    if (movePending) {
      movePending = false;
      if (!closed) render();
    }
  }, MOVE_REQUEST_TIMEOUT_MS);
}

function handleJoinSeat() {
  if (closed || fatalShown || leaving || !tableSnapshot || !self) return;
  if (self.role !== ROLES.VISITOR) return;
  if (joinableSeat() === null || seatRequestPending) return;
  chooserError = '';
  seatRequestPending = 'join';
  if (!send({ type: TABLE_IN.TAKE_SEAT })) {
    seatRequestPending = null;
    showToast('Still connecting — try again in a moment.', 'error');
  } else {
    setSeatRequestTimer();
  }
  renderChooser();
}

function handleWatch() {
  if (closed || fatalShown || leaving || !tableSnapshot || !self) return;
  if (self.role !== ROLES.VISITOR || seatRequestPending) return;
  chooserError = '';
  seatRequestPending = 'watch';
  if (!send({ type: TABLE_IN.WATCH })) {
    seatRequestPending = null;
    showToast('Still connecting — try again in a moment.', 'error');
  } else {
    setSeatRequestTimer();
  }
  renderChooser();
}

function setSeatRequestTimer() {
  clearTimeout(seatRequestTimer);
  seatRequestTimer = setTimeout(() => {
    if (!seatRequestPending) return;
    seatRequestPending = null;
    if (!closed && !fatalShown) render();
  }, SEAT_REQUEST_TIMEOUT_MS);
}

function handleRematchVote() {
  if (closed || fatalShown || leaving || !tableSnapshot || !self) return;
  if (mySeat() === null) return;
  if (tableSnapshot.status !== 'finished') return;
  const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
  if (votes.includes(self.sessionId) || rematchPending) return;
  rematchPending = true;
  render();
  if (!send({ type: TABLE_IN.REMATCH_VOTE })) {
    rematchPending = false;
    showToast('Still connecting — try again in a moment.', 'error');
    render();
  } else {
    clearTimeout(rematchTimer);
    rematchTimer = setTimeout(() => {
      if (rematchPending) {
        rematchPending = false;
        if (!closed) render();
      }
    }, REMATCH_REQUEST_TIMEOUT_MS);
  }
}

function onBackClick(event) {
  if (leaving) {
    event.preventDefault();
    return;
  }
  if (fatalShown || closed) return; // normal anchor navigation
  event.preventDefault();
  leaving = true;
  // Harmless for spectators/visitors and required for seated players.
  send({ type: TABLE_IN.LEAVE });
  setTimeout(() => {
    window.location.href = lobbyHref();
  }, LEAVE_DELAY_MS);
}

// ---------------------------------------------------------------------------
// Host authoritative loop
// ---------------------------------------------------------------------------
function maybeInitHostState() {
  if (!tableSnapshot || !self || !engine || closed || fatalShown) return;
  if (!amHost()) return;
  if (tableSnapshot.status !== 'playing') return;

  const state = tableSnapshot.gameState;
  const valid =
    !!state &&
    typeof state === 'object' &&
    state.board != null &&
    state.status !== 'finished' &&
    (!state.game || state.game === gameId);
  if (valid) return;

  if (initInFlight) {
    if ((state === null || state === undefined) && pendingInitState) {
      tableSnapshot = { ...tableSnapshot, gameState: pendingInitState };
    }
    return;
  }

  let fresh;
  try {
    fresh = engine.createState();
  } catch {
    fresh = null;
  }
  if (!fresh || typeof fresh !== 'object' || fresh.board == null) return;

  initInFlight = true;
  pendingInitState = fresh;
  if (!send({ type: TABLE_IN.STATE, state: fresh })) {
    initInFlight = false;
    pendingInitState = null;
    return;
  }
  tableSnapshot = {
    ...tableSnapshot,
    gameState: fresh,
    status: fresh.status === 'finished' ? 'finished' : 'playing'
  };
  selectedFrom = null;
}

function handleMoveRequest(msg) {
  if (closed || fatalShown || leaving || !tableSnapshot || !self || !engine) return;
  if (!amHost()) return;
  const state = tableSnapshot.gameState;
  if (!state || typeof state !== 'object' || state.status !== 'playing') return;
  if (tableSnapshot.status !== 'playing') return;
  if (state.turn !== 1) return;

  // Only the seated guest (seat 1) may send move requests.
  const guest = seatAt(1);
  if (!guest || guest.reserved || guest.sessionId !== msg.fromSessionId) return;
  if (msg.fromSessionId === self.sessionId) return;
  if (!msg.move || typeof msg.move !== 'object') return;

  let legal;
  try {
    legal = engine.legalMoves(state);
  } catch {
    return;
  }
  if (!Array.isArray(legal)) return;
  const key = stableStringify(msg.move);
  const matched = legal.find((m) => stableStringify(m) === key);
  if (!matched) return;

  let next;
  try {
    next = engine.applyMove(state, matched, 1);
  } catch {
    return;
  }
  if (!next || typeof next !== 'object' || next.board == null) return;

  tableSnapshot = {
    ...tableSnapshot,
    gameState: next,
    status: next.status === 'finished' ? 'finished' : 'playing'
  };
  selectedFrom = null;
  render();
  send({ type: TABLE_IN.STATE, state: next });
}

// ---------------------------------------------------------------------------
// Wire event handlers
// ---------------------------------------------------------------------------
function handleTableState(msg) {
  if (closed || fatalShown || leaving) return;
  const nextTable = msg.table;
  const nextYou = msg.you;
  if (!nextTable || typeof nextTable !== 'object' || !nextYou || typeof nextYou !== 'object') return;

  tableSnapshot = nextTable;
  self = nextYou;
  connected = true;

  // Clear per-request transient state.
  seatRequestPending = null;
  clearTimeout(seatRequestTimer);
  movePending = false;
  clearTimeout(movePendingTimer);
  if (keepChooserError) {
    keepChooserError = false;
  } else {
    chooserError = '';
  }

  const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
  if (tableSnapshot.status !== 'finished' || votes.includes(self.sessionId)) {
    rematchPending = false;
    clearTimeout(rematchTimer);
  }

  const isPlaying = tableSnapshot.status === 'playing';
  const state = tableSnapshot.gameState;
  if (isPlaying && (state === null || state === undefined) && initInFlight && pendingInitState) {
    // Optimistically keep showing the initial state we already sent until the echo arrives.
    tableSnapshot = { ...tableSnapshot, gameState: pendingInitState };
  } else {
    initInFlight = false;
    pendingInitState = null;
  }

  if (self.role !== ROLES.HOST && self.role !== ROLES.GUEST) {
    selectedFrom = null;
  } else if (tableSnapshot.status !== 'playing' || !tableSnapshot.gameState) {
    selectedFrom = null;
  }

  // Fallback for servers that do not apply mode=watch automatically.
  if (requestedMode === 'watch' && self.role === ROLES.VISITOR && !autoWatchSent) {
    autoWatchSent = true;
    seatRequestPending = 'watch';
    if (!send({ type: TABLE_IN.WATCH })) {
      seatRequestPending = null;
    } else {
      setSeatRequestTimer();
    }
  }

  // mode=join is attempted server-side; explain if we're still a visitor.
  if (requestedMode === 'join' && self.role === ROLES.VISITOR && !joinNoticeShown) {
    joinNoticeShown = true;
    chooserError = joinableSeat() !== null
      ? 'We couldn’t seat you automatically — that seat may have just been taken. Try an open seat or watch instead.'
      : 'We couldn’t seat you automatically — both seats are taken. You can watch the match instead.';
    keepChooserError = true;
  }

  maybeInitHostState();
  render();
}

function handleClosedMessage(msg) {
  if (closed) return;
  const reason = msg.reason === CLOSE_REASONS.HOST_LEFT
    ? CLOSE_REASONS.HOST_LEFT
    : CLOSE_REASONS.TABLE_CLOSED;
  showClosedOverlay(reason);
}

function handleServerError(msg) {
  const code = typeof msg.code === 'string' ? msg.code : '';
  const message = typeof msg.message === 'string' && msg.message.trim()
    ? msg.message.trim()
    : 'Something went wrong.';

  if (code === 'TABLE_NOT_FOUND') {
    showFatal('Table not found', 'We couldn’t find this table. It may have closed, or the link may be incomplete.');
    return;
  }
  if (code === 'TABLE_CLOSED') {
    showClosedOverlay(CLOSE_REASONS.TABLE_CLOSED);
    return;
  }
  if (code === 'INVALID_GAME' || code === 'INVALID_SESSION' || code === 'INVALID_NAME' || (code === 'BAD_REQUEST' && !tableSnapshot)) {
    showFatal('Can’t open this table', message);
    return;
  }
  if (code === 'SEAT_UNAVAILABLE' || code === 'ALREADY_SEATED' || code === 'NOT_INVITED') {
    seatRequestPending = null;
    clearTimeout(seatRequestTimer);
    if (self && self.role === ROLES.VISITOR) {
      chooserError = code === 'SEAT_UNAVAILABLE'
        ? 'That seat was just taken. Pick another open seat or watch the match.'
        : message;
      keepChooserError = true;
    }
    showToast(message, 'error');
    if (tableSnapshot) {
      render();
      send({ type: TABLE_IN.RESYNC });
    }
    return;
  }
  if (code === 'NOT_HOST') {
    initInFlight = false;
    pendingInitState = null;
  }
  showToast(message, 'error');
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
  if (leaving) return;
  switch (msg.type) {
    case TABLE_OUT.TABLE_STATE:
      handleTableState(msg);
      break;
    case TABLE_OUT.MOVE_REQUEST:
      handleMoveRequest(msg);
      break;
    case TABLE_OUT.NOTICE:
      showToast(msg.message, msg.level || 'info');
      break;
    case TABLE_OUT.CLOSED:
      handleClosedMessage(msg);
      break;
    case TABLE_OUT.ERROR:
      handleServerError(msg);
      break;
    default:
      break;
  }
}

function handleOpen() {
  connected = true;
}

function handleSocketError() {
  // A close event follows; the close handler shows the disconnected UI.
}

function handleSocketClose(event, wasManual) {
  connected = false;
  if (leaving || wasManual || closed || fatalShown) return;
  const raw = event && typeof event.reason === 'string' ? event.reason : '';
  const lower = raw.toLowerCase();

  if (lower.includes(CLOSE_REASONS.HOST_LEFT)) {
    showClosedOverlay(CLOSE_REASONS.HOST_LEFT);
    return;
  }
  if (lower.includes(CLOSE_REASONS.TABLE_CLOSED) || lower.includes('closed')) {
    showClosedOverlay(CLOSE_REASONS.TABLE_CLOSED);
    return;
  }
  if (lower.includes('not_found') || lower.includes('not found')) {
    showFatal('Table not found', 'We couldn’t find this table. It may have closed, or the link may be incomplete.');
    return;
  }
  if (!tableSnapshot) {
    showFatal(
      'Couldn’t join the table',
      'The connection to this table closed before it could load. Head back to the lobby and try again.'
    );
    return;
  }
  showClosedOverlay('disconnected');
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function bindEvents() {
  backLink?.addEventListener('click', onBackClick);
  joinSeatBtn?.addEventListener('click', handleJoinSeat);
  watchBtn?.addEventListener('click', handleWatch);
  rematchBtn?.addEventListener('click', handleRematchVote);
  copyBtn?.addEventListener('click', copyShareLink);
  shareInput?.addEventListener('click', () => {
    try {
      shareInput.select();
    } catch {
      // ignore
    }
  });
  shareInput?.addEventListener('focus', () => {
    try {
      shareInput.select();
    } catch {
      // ignore
    }
  });
}

function boot() {
  bindEvents();

  const params = new URLSearchParams(window.location.search);
  gameId = params.get('game');
  tableId = params.get('table') || '';
  const modeParam = params.get('mode');
  requestedMode = modeParam === 'join' || modeParam === 'watch' ? modeParam : 'visitor';

  if (!isGameId(gameId)) {
    showFatal(
      'Unknown game',
      'That game isn’t available at this table. Pick Tic-Tac-Toe or Checkers from the lobby.'
    );
    return;
  }

  const gameInfo = GAMES[gameId];
  if (gameNameEl) gameNameEl.textContent = gameInfo.name;
  if (backLink) backLink.href = lobbyHref();
  if (fatalLobbyLink) fatalLobbyLink.href = lobbyHref();
  if (closedLobbyLink) closedLobbyLink.href = lobbyHref();
  document.title = `${gameInfo.name} · Lodalite`;

  if (!tableId || tableId.length > 128) {
    showFatal(
      'Table not found',
      'This link is missing a table id. Head back to the lobby to find or start a table.'
    );
    return;
  }

  try {
    engine = getEngine(gameId);
  } catch {
    engine = null;
  }
  if (
    !engine ||
    typeof engine.createState !== 'function' ||
    typeof engine.legalMoves !== 'function' ||
    typeof engine.applyMove !== 'function'
  ) {
    showFatal(
      'Game unavailable',
      'This game couldn’t be loaded. Please return to the lobby and try again.'
    );
    return;
  }

  identity = getIdentity();

  const shareUrl = tableShareUrl(gameId, tableId);
  if (shareInput) shareInput.value = shareUrl;
  renderQr(qrCodeEl, shareUrl);

  wire = new WireSocket(
    '/ws/table',
    {
      game: gameId,
      table: tableId,
      session: identity.sessionId,
      name: identity.nickname,
      mode: requestedMode
    },
    {
      autoReconnect: false,
      onOpen: handleOpen,
      onMessage: handleMessage,
      onClose: handleSocketClose,
      onError: handleSocketError
    }
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
