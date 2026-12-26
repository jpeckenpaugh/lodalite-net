// Table view: fullscreen board, seats/turn, share/participants, results/rematch,
// spectators, visitor chooser, leave confirmation, connection recovery.
import {
  GAMES,
  ROLES,
  TABLE_STATUS,
  TABLE_IN,
  TABLE_OUT,
  CLOSE_REASONS,
  ERRORS,
  isGameId
} from '../../shared/protocol.js';
import { tableShareUrl } from '../config.js';
import { renderBoard as renderBoardDOM } from '../table-render.js';
import { getEngine } from '../games/index.js';
import { chooseMove } from '../ai/index.js';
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
import { hopAnimationDuration } from '../renderers/chinese-checkers.js';
import { SEAT_NAMES as CC_SEAT_NAMES } from '../../shared/chinese-checkers.js';

const TIC_TAC_TOE = 'tic-tac-toe';
const CHECKERS = 'checkers';
const CHESS = 'chess';
const GEM_MINER = 'gem-miner';
const XIANGQI = 'xiangqi';
const SIZIQI = 'siziqi';
const SOLITAIRE = 'solitaire';
const PLUGIN_GAMES = new Set([
  'hearts', 'gin-rummy', 'crazy-eights', 'backgammon', 'reversi',
  'nine-mens-morris', 'dots-and-boxes', 'battleship', 'liars-dice', 'word-hunt',
  'spades', 'cribbage', 'dominoes', 'yacht', 'gomoku', 'quarto', 'mancala',
  'chinese-checkers', 'mastermind', 'mahjong-solitaire',
  'go', 'ludo', 'pentago', 'quoridor', 'set', 'peg-solitaire', 'sudoku', 'hive',
  'word-duel', 'coup', 'hex', 'onitama', 'abalone', 'blokus', 'tsuro',
  'love-letter', 'skull', 'farkle', 'freecell', '2048', 'kenken', 'spelling-bee'
]);
const LOCAL_AI_GAMES = new Set(['hearts', 'crazy-eights', 'liars-dice', 'spades', 'ludo', 'coup', 'love-letter', 'skull', 'chinese-checkers']);
const LOCAL_AI_DIFFICULTY = ['regular', 'easy', 'regular', 'pro', 'regular', 'pro'];
const isPluginGame = () => PLUGIN_GAMES.has(gameId);
const ROLES_SET = new Set(Object.values(ROLES));
const TIMEOUTS = { seat: 7000, move: 6000, rematch: 5000 };
const AI_DELAYS = { easy: 420, regular: 520, pro: 640 };
const PROMOTION_LABELS = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
const PROMOTION_ORDER = ['q', 'r', 'b', 'n'];
const PROMOTION_GLYPHS = {
  0: { q: '♕', r: '♖', b: '♗', n: '♘' },
  1: { q: '♛', r: '♜', b: '♝', n: '♞' }
};

export function createTableView({ root, ctx }) {
  root.innerHTML = `
    <div class="table-view" id="table-view">
      <div class="table-layout" id="table-layout">
        <div class="table-topline">
          <div class="turn-indicator" id="turnIndicator" data-state="idle">
            <span class="turn-dot" id="turnDot" aria-hidden="true"></span>
            <span class="turn-text" id="turnText">Connecting…</span>
            <span class="role-chip" id="tableRoleChip"></span>
          </div>
          <div class="table-seats">
            <div class="table-seat-card" id="tableSeat0"></div>
            <div class="table-seat-card" id="tableSeat1"></div>
          </div>
        </div>
        <div class="table-board-area" id="tableBoardArea">
          <div class="board-frame" id="boardFrame">
            <div id="board" class="board-surface"></div>
            <div id="boardEmpty" class="board-empty" hidden>
              <h2 id="boardEmptyTitle">Waiting…</h2>
            </div>
          </div>
        </div>
      </div>
    </div>`;

  const tableLayout = root.querySelector('#table-layout');
  const boardArea = root.querySelector('#tableBoardArea');
  const boardFrame = root.querySelector('#boardFrame');
  const boardEl = root.querySelector('#board');
  const boardEmptyEl = root.querySelector('#boardEmpty');
  const boardEmptyTitle = root.querySelector('#boardEmptyTitle');
  const turnIndicator = root.querySelector('#turnIndicator');
  const turnText = root.querySelector('#turnText');
  const roleChip = root.querySelector('#tableRoleChip');
  const seatEls = [root.querySelector('#tableSeat0'), root.querySelector('#tableSeat1')];

  let active = false;
  let gameId = null;
  let tableId = null;
  let requestedMode = 'visitor';
  let engine = null;
  let soloMode = false;
  let soloRound = 1;
  let flagMode = false;
  let aiTimer = null;
  let aiToken = 0;
  let aiPendingKey = '';
  let promotionModal = null;

  let tableSnapshot = null;
  let you = null;
  let selfRole = null;

  let closed = false;
  let fatal = false;
  let leaving = false;
  let leavingSent = false;
  let joinNoticeShown = false;
  let autoWatchSent = false;

  let selectedFrom = null;
  let remoteDraft = null;
  let localDraftKey = '';
  let draftStateKey = '';
  let solitaireSelected = null;
  let movePending = false;
  let movePendingTimer = null;
  let seatRequestPending = null;
  let seatRequestTimer = null;
  let rematchPending = false;
  let rematchTimer = null;

  let initInFlight = false;
  let pendingInitState = null;
  let nextRound = 1;

  let chooserError = '';
  let chooserModal = null;
  let shareModal = null;
  let participantsDrawer = null;
  let resultsModal = null;
  let resultsOpenKey = '';
  let resultsDismissedKey = '';
  let connectionStatus = null;
  let reconnecting = false;

  let soundBaselineSet = false;
  let soundMoveKey = '';
  let soundFinishedKey = '';
  let soundWasFinished = false;

  let resizeObserver = null;
  let fitFrame = 0;

  const $ = (id) => root.querySelector(`#${id}`);

  /* ------------------------------ Helpers -------------------------------- */

  function mySeat() {
    if (!selfRole) return null;
    if (selfRole === ROLES.HOST) return 0;
    if (selfRole === ROLES.GUEST) return 1;
    return null;
  }

  function isWordDuel() {
    return gameId === 'word-duel';
  }

  function normalizeDraftPlacements(raw) {
    const out = [];
    if (!Array.isArray(raw)) return out;
    for (const entry of raw) {
      if (out.length >= 7) break;
      if (!entry || typeof entry !== 'object') continue;
      const { r, c } = entry;
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 14 || c < 0 || c > 14) {
        continue;
      }
      const letter = typeof entry.letter === 'string' ? entry.letter.toUpperCase() : '';
      if (!/^[A-Z]$/.test(letter)) continue;
      out.push({ r, c, letter });
    }
    return out;
  }

  function draftKey(placements) {
    return placements
      .map((p) => `${p.r},${p.c}:${p.letter}`)
      .sort()
      .join('|');
  }

  function sendLocalDraft(placements) {
    if (!isWordDuel()) return;
    const normalized = normalizeDraftPlacements(placements);
    const key = draftKey(normalized);
    if (key === localDraftKey) return;
    if (
      ctx.wire.sendTable({
        type: TABLE_IN.DRAFT,
        draft: { placements: normalized }
      })
    ) {
      localDraftKey = key;
    }
  }

  function clearLocalDraft() {
    if (!isWordDuel()) {
      localDraftKey = '';
      return;
    }
    if (!localDraftKey) return;
    if (
      ctx.wire.sendTable({
        type: TABLE_IN.DRAFT,
        draft: { placements: [] }
      })
    ) {
      localDraftKey = '';
    }
  }

  function currentDraftStateKey() {
    const state = tableSnapshot?.gameState;
    if (!state || typeof state !== 'object') return '';
    return `${tableSnapshot?.status ?? ''}:${state.round ?? 1}:${state.moveCount ?? 0}:${state.turn ?? ''}:${state.status ?? ''}`;
  }

  function amHost() {
    return Boolean(
      selfRole === ROLES.HOST &&
        you &&
        tableSnapshot &&
        you.sessionId === tableSnapshot.hostSessionId
    );
  }

  function seatAt(index) {
    const seats = tableSnapshot && Array.isArray(tableSnapshot.seats) ? tableSnapshot.seats : null;
    const seat = seats ? seats[index] : null;
    return seat && typeof seat === 'object' ? seat : null;
  }

  function seatName(index) {
    const seat = seatAt(index);
    if (seat?.nickname) return seat.nickname;
    if (index === 0 && tableSnapshot?.hostName) return tableSnapshot.hostName;
    return index === 0 ? 'Host' : 'Guest';
  }

  function selfIdentity() {
    try {
      return ctx.getIdentity();
    } catch {
      return {};
    }
  }

  function seatPortrait(seat, { size = 30, className = 'seat-avatar', state = 'idle' } = {}) {
    if (!seat) return '';
    const ai = isAiSeat(seat);
    const meta = ai
      ? aiPortraitMeta(gameId, { ...seat, id: seat.opponentId, name: seat.nickname || 'AI opponent' })
      : null;
    return portraitForPerson(seat, {
      gameId,
      self: selfIdentity(),
      size,
      className,
      state,
      accent: meta ? meta.accent : '',
      decorative: true
    });
  }

  function pieceName(seat) {
    if (gameId === TIC_TAC_TOE) return seat === 0 ? 'X' : 'O';
    if (gameId === CHESS) return seat === 0 ? 'White' : 'Black';
    if (gameId === XIANGQI) return seat === 0 ? 'Red' : 'Black';
    if (gameId === SIZIQI) return seat === 0 ? 'Red' : 'Yellow';
    if (gameId === SOLITAIRE) return 'Solo';
    return seat === 0 ? 'Gold' : 'Teal';
  }

  function aiDifficultyLabel(difficulty) {
    if (typeof difficulty !== 'string') return '';
    return AI_DIFFICULTY_LABELS[difficulty] || difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  }

  function aiLabel(seat) {
    const label = aiDifficultyLabel(seat?.difficulty);
    return label ? `AI · ${label}` : 'AI';
  }

  function aiTurnSeat(state) {
    if (!state || typeof state !== 'object') return -1;
    const turn = state.turn === 1 ? 1 : state.turn === 0 ? 0 : -1;
    if (turn < 0) return -1;
    return isAiSeat(seatAt(turn)) ? turn : -1;
  }

  function aiStateKey(state) {
    return `${state.round ?? 1}:${state.moveCount ?? 0}:${state.turn}`;
  }

  function clearAiTimer() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiToken += 1;
    aiPendingKey = '';
  }

  function closePromotionModal(immediate = false) {
    if (promotionModal?.isOpen()) {
      const modal = promotionModal;
      promotionModal = null;
      modal.close({ immediate });
    }
    promotionModal = null;
  }

  function joinableSeat() {
    if (!tableSnapshot || !you) return null;
    if (tableSnapshot.singlePlayer) return null;
    const seats = Array.isArray(tableSnapshot.seats) ? tableSnapshot.seats : [null, null];
    for (let i = 0; i < 2; i += 1) {
      const seat = seats[i];
      if (seat && seat.reserved && seat.sessionId === you.sessionId) return i;
    }
    for (let i = 0; i < 2; i += 1) {
      if (!seats[i]) return i;
    }
    return null;
  }

  function currentFinishedKey() {
    const state = tableSnapshot?.gameState;
    const finished =
      tableSnapshot?.status === TABLE_STATUS.FINISHED ||
      (state && state.status === 'finished');
    if (!finished || !state) return '';
    return `${state.round ?? 1}:${state.moveCount ?? 0}:${state.winner ?? 'd'}`;
  }

  function closeDrawerHandle(handle) {
    if (handle?.isOpen?.()) handle.close({ immediate: true });
  }

  function closeViewModals() {
    if (chooserModal?.isOpen()) chooserModal.close({ immediate: true });
    chooserModal = null;
    if (shareModal?.isOpen()) shareModal.close({ immediate: true });
    shareModal = null;
    if (resultsModal?.isOpen()) resultsModal.close({ immediate: true });
    resultsModal = null;
    resultsOpenKey = '';
    closePromotionModal(true);
    closeDrawerHandle(participantsDrawer);
    participantsDrawer = null;
  }

  /* ------------------------------- Fit board ----------------------------- */

  function fitBoard() {
    if (!boardArea || !boardFrame) return;
    const rect = boardArea.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (PLUGIN_GAMES.has(gameId)) {
      boardFrame.style.width = `${Math.max(80, Math.floor(rect.width))}px`;
      boardFrame.style.height = `${Math.max(80, Math.floor(rect.height))}px`;
    } else if (gameId === XIANGQI) {
      const h = Math.max(80, Math.floor(Math.min(rect.height, (rect.width * 10) / 9)));
      const w = Math.floor((h * 9) / 10);
      boardFrame.style.width = `${w}px`;
      boardFrame.style.height = `${h}px`;
    } else if (gameId === SIZIQI) {
      const h = Math.max(80, Math.floor(Math.min(rect.height, (rect.width * 6) / 7)));
      const w = Math.floor((h * 7) / 6);
      boardFrame.style.width = `${w}px`;
      boardFrame.style.height = `${h}px`;
    } else if (gameId === SOLITAIRE) {
      boardFrame.style.width = `${Math.max(80, Math.floor(rect.width))}px`;
      boardFrame.style.height = `${Math.max(80, Math.floor(rect.height))}px`;
    } else {
      const size = Math.max(80, Math.floor(Math.min(rect.width, rect.height)));
      boardFrame.style.width = `${size}px`;
      boardFrame.style.height = `${size}px`;
    }
  }

  function scheduleFit() {
    if (fitFrame) cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      fitBoard();
    });
  }

  /* ------------------------------- Rendering ----------------------------- */

  function renderSeat(index) {
    const el = seatEls[index];
    const seat = seatAt(index);
    const reserved = Boolean(seat && seat.reserved);
    const occupied = Boolean(seat && !reserved);
    const isAI = occupied && isAiSeat(seat);
    const mine = mySeat() === index;
    const isMe = Boolean(seat && you && seat.sessionId === you.sessionId);
    const state = tableSnapshot?.gameState;
    const isActive = Boolean(
      state && state.status === 'playing' && tableSnapshot?.status === TABLE_STATUS.PLAYING && state.turn === index
    );
    const finished = Boolean(
      tableSnapshot?.status === TABLE_STATUS.FINISHED || (state && state.status === 'finished')
    );
    const isWinner = Boolean(
      finished && state && (state.winner === 0 || state.winner === 1) && state.winner === index
    );

    el.className = 'table-seat-card';
    if (!seat) el.classList.add('is-open');
    if (reserved) el.classList.add('is-reserved');
    if (isAI) el.classList.add('is-ai');
    if (mine || (isMe && occupied)) el.classList.add('is-me');
    if (isActive) el.classList.add('is-active');
    if (isWinner) el.classList.add('is-winner');

    const displayName = !seat
      ? 'Open seat'
      : reserved
        ? `Invited: ${seat.nickname || 'Player'}`
        : seat.nickname || seatName(index);

    const badges = [];
    badges.push(`<span class="seat-piece piece-${index}">${esc(pieceName(index))}</span>`);
    if (isAI) {
      badges.push(`<span class="seat-role-tag seat-ai-tag">${esc(aiLabel(seat))}</span>`);
    } else if (index === 0) {
      badges.push('<span class="seat-role-tag">Host</span>');
    } else if (occupied) {
      badges.push('<span class="seat-role-tag">Guest</span>');
    } else if (reserved) {
      badges.push('<span class="seat-role-tag">Reserved</span>');
    }
    if (isMe) badges.push('<span class="you-tag">You</span>');
    if (isActive) {
      const label = isAI
        ? 'Thinking…'
        : mine
          ? 'Your turn'
          : mySeat() !== null
            ? 'Opponent’s turn'
            : 'Playing now';
      badges.push(`<span class="turn-badge">${esc(label)}</span>`);
    }
    if (isWinner) badges.push('<span class="winner-badge">Winner</span>');

    const aiMeta = isAI
      ? aiPortraitMeta(gameId, { ...seat, id: seat.opponentId, name: displayName })
      : null;
    if (isAI) el.style.setProperty('--seat-accent', aiMeta?.accent || '#5eead4');
    else el.style.removeProperty('--seat-accent');
    let portraitState = 'idle';
    if (reserved) portraitState = 'joining';
    else if (isAI && isActive) portraitState = 'thinking';
    else if (finished && occupied && state && (state.winner === 0 || state.winner === 1)) {
      portraitState = state.winner === index ? 'win' : 'loss';
    } else if (finished && occupied && soloMode) {
      portraitState = state?.result === 'cleared' ? 'win' : 'loss';
    }
    let avatarHtml = '';
    if (isAI) {
      avatarHtml = seatPortrait(seat, { size: 30, className: 'seat-avatar', state: portraitState });
    } else if (seat) {
      avatarHtml = seatPortrait(seat, {
        size: 30,
        className: `seat-avatar seat-avatar-human${reserved ? ' is-reserved' : ''}`,
        state: portraitState
      });
    }
    el.innerHTML = `
      <div class="seat-head">
        ${avatarHtml}
        ${isAI ? `<span class="ai-legacy-glyph" hidden>${esc(seat.avatar || '')}</span>` : ''}
        <span class="seat-slot">${isAI ? 'AI' : index === 0 ? 'Host' : 'Guest'}</span>
        <span class="seat-badges-inline">${badges.join('')}</span>
      </div>
      <div class="seat-name">${esc(displayName)}</div>`;
    hydratePortraits(el);
    el.setAttribute(
      'aria-label',
      [
        `Player ${index + 1}`,
        isAI ? 'AI opponent' : index === 0 ? 'host' : 'guest',
        !seat ? 'open seat' : reserved ? `invited ${seat.nickname || 'player'}, reserved` : seat.nickname || 'player',
        isAI ? aiLabel(seat) : '',
        pieceName(index),
        isActive ? (isAI ? 'thinking' : mine ? 'your turn' : 'active turn') : '',
        isWinner ? 'winner' : ''
      ]
        .filter(Boolean)
        .join(', ')
    );
  }

  function updateTurnBar(state, seat, finishing) {
    turnIndicator.classList.remove(
      'is-idle',
      'is-my-turn',
      'is-turn-host',
      'is-turn-guest',
      'is-finished',
      'is-ai-thinking'
    );
    let text = '';
    let idle = false;
    if (soloMode) {
      idle = false;
      if (!state) {
        text = 'Solo';
      } else if (finishing || state.status === 'finished') {
        turnIndicator.classList.add('is-finished');
        text =
          state.result === 'cleared'
            ? `Minefield cleared · Gems ${state.revealedSafe ?? 0}/${state.safeTotal ?? 54}`
            : 'Boom — you hit a mine';
      } else {
        turnIndicator.classList.add('is-my-turn');
        const flags = Array.isArray(state.board)
          ? state.board.reduce((total, cell) => total + (cell?.flagged ? 1 : 0), 0)
          : 0;
        text = `Solo · Gems ${state.revealedSafe ?? 0}/${state.safeTotal ?? 54}${
          flags ? ` · ${flags} flagged` : ''
        }${flagMode ? ' · Flag mode' : ''}`;
      }
      turnText.textContent = text;
      return;
    }
    if (
      gameId === 'chinese-checkers' &&
      tableSnapshot &&
      state &&
      state.status === 'playing' &&
      (state.seatCount > 2 || tableSnapshot.singlePlayer)
    ) {
      const turnCount = Number.isInteger(state.seatCount) ? state.seatCount : 2;
      const turnSeat =
        Number.isInteger(state.turn) && state.turn >= 0 && state.turn < turnCount
          ? state.turn
          : 0;
      const localAi = Boolean(tableSnapshot.singlePlayer);
      const turnIsAI = localAi ? turnSeat !== 0 : isAiSeat(seatAt(turnSeat));
      const name = CC_SEAT_NAMES[turnSeat] || `Seat ${turnSeat + 1}`;
      turnIndicator.classList.add(
        turnSeat % 2 === 0 ? 'is-turn-host' : 'is-turn-guest'
      );
      if (turnIsAI) {
        turnIndicator.classList.add('is-ai-thinking');
        text = `${name}${localAi ? ' (AI)' : ''} is thinking…`;
      } else if (seat === turnSeat) {
        turnIndicator.classList.add('is-my-turn');
        text = 'Your turn';
      } else {
        text = `${name} to move`;
      }
    } else if (gameId === SOLITAIRE && tableSnapshot && state && state.status === 'playing') {
      const opts = state.options || {};
      const redeals = opts.redeals === -1 || opts.redeals === undefined ? 'unlimited redeals' : `${state.redealsLeft ?? opts.redeals} redeal${(state.redealsLeft ?? opts.redeals) === 1 ? '' : 's'} left`;
      text = `Klondike · Draw ${opts.drawCount === 3 ? '3' : '1'} · ${redeals}`;
    } else if (!tableSnapshot) {
      text = 'Connecting…';
      idle = true;
    } else if (!state) {
      idle = true;
      if (tableSnapshot.status === TABLE_STATUS.WAITING) text = 'Waiting for an opponent';
      else if (tableSnapshot.status === TABLE_STATUS.PLAYING) text = seat === 0 ? 'Starting…' : 'Waiting for host';
      else if (tableSnapshot.status === TABLE_STATUS.FINISHED) text = 'Round finished';
      else text = 'Waiting…';
    } else if (finishing) {
      turnIndicator.classList.add('is-finished');
      text = 'Round finished';
    } else {
      const turnSeat = state.turn === 1 ? 1 : 0;
      const turnIsAI = isAiSeat(seatAt(turnSeat));
      turnIndicator.classList.add(turnSeat === 0 ? 'is-turn-host' : 'is-turn-guest');
      if (turnIsAI) turnIndicator.classList.add('is-ai-thinking');
      const piece = pieceName(turnSeat);
      const pieceSuffix = gameId === GEM_MINER || gameId === SOLITAIRE ? '' : ` · ${piece}`;
      const checkSuffix = (gameId === CHESS || gameId === XIANGQI) && state.inCheck ? ' — Check!' : '';
      if (turnIsAI) {
        text = `${seatName(turnSeat)} is thinking…${checkSuffix}`;
      } else if (seat === turnSeat) {
        turnIndicator.classList.add('is-my-turn');
        text = `Your turn${pieceSuffix}${checkSuffix}`;
      } else if (seat !== null) {
        text = `${seatName(turnSeat)}'s turn${pieceSuffix}${checkSuffix}`;
      } else {
        text = `${seatName(turnSeat)} to move${pieceSuffix}${checkSuffix}`;
      }
    }
    if (idle) turnIndicator.classList.add('is-idle');
    turnText.textContent = text;
  }

  function renderTopline() {
    const single = Boolean(tableSnapshot?.singlePlayer);
    tableLayout.classList.toggle('is-single-player', single);
    if (single) {
      if (seatEls[1]) seatEls[1].hidden = true;
      renderSeat(0);
    } else {
      if (seatEls[1]) seatEls[1].hidden = false;
      if (!soloMode) {
        renderSeat(0);
        renderSeat(1);
      }
    }
    const state = tableSnapshot?.gameState;
    const seat = mySeat();
    const finishing = Boolean(
      tableSnapshot &&
        (tableSnapshot.status === TABLE_STATUS.FINISHED || (state && state.status === 'finished'))
    );
    updateTurnBar(state, seat, finishing);
    let roleLabel = '';
    if (soloMode) {
      roleLabel = 'Solo';
    } else if (selfRole === ROLES.HOST) {
      roleLabel = 'Host';
    } else if (selfRole === ROLES.GUEST) {
      roleLabel = 'Guest';
    } else if (selfRole === ROLES.SPECTATOR) {
      roleLabel = 'Spectator';
    } else if (selfRole === ROLES.VISITOR) {
      roleLabel = 'Visitor';
    }
    if (roleChip) {
      roleChip.textContent = roleLabel;
      roleChip.hidden = !roleLabel;
      roleChip.dataset.role = soloMode ? 'solo' : selfRole || '';
    }
  }

  function emptyTitle() {
    if (!tableSnapshot) return 'Connecting…';
    const seat = mySeat();
    const seat1 = seatAt(1);
    if (tableSnapshot.status === TABLE_STATUS.WAITING) {
      if (seat1?.reserved) return `Waiting for ${seat1.nickname || 'player'}`;
      return 'Waiting for an opponent';
    }
    if (tableSnapshot.status === TABLE_STATUS.PLAYING) {
      return seat === 0 ? 'Starting…' : 'Waiting for host';
    }
    if (tableSnapshot.status === TABLE_STATUS.FINISHED) return 'Round complete';
    return 'Waiting…';
  }

  function renderBoard() {
    if (!tableSnapshot) {
      boardEl.hidden = true;
      boardEmptyEl.hidden = false;
      boardEmptyTitle.textContent = 'Connecting…';
      return;
    }
    const state = tableSnapshot.gameState;
    const seat = mySeat();
    const hasState = Boolean(state && typeof state === 'object' && (state.board || gameId === SOLITAIRE || PLUGIN_GAMES.has(gameId)));
    const finishing = Boolean(
      tableSnapshot.status === TABLE_STATUS.FINISHED || (state && state.status === 'finished')
    );
    const playing = Boolean(
      hasState && state.status === 'playing' && tableSnapshot.status === TABLE_STATUS.PLAYING
    );

    let allLegal = [];
    if (playing && engine) {
      try {
        const moves = engine.legalMoves(state);
        if (Array.isArray(moves)) allLegal = moves;
      } catch {
        allLegal = [];
      }
    }

    if (gameId === SOLITAIRE && solitaireSelected && playing) {
      const stillLegal = allLegal.some((m) => {
        if (!m || m.type !== 'move' || !m.from) return false;
        if (m.from.zone === 'waste') return solitaireSelected === 'waste';
        if (m.from.zone === 'tableau') {
          return solitaireSelected === `tableau:${m.from.pile}:${m.from.index}`;
        }
        return false;
      });
      if (!stillLegal) solitaireSelected = null;
    }
    if (!PLUGIN_GAMES.has(gameId) && (gameId === CHECKERS || gameId === CHESS || gameId === XIANGQI) && selectedFrom && playing) {
      const hasSource = allLegal.some(
        (m) =>
          m &&
          Array.isArray(m.from) &&
          m.from[0] === selectedFrom[0] &&
          m.from[1] === selectedFrom[1]
      );
      if (!hasSource) selectedFrom = null;
    }

    const interactive = Boolean(
      playing &&
        seat !== null &&
        state.turn === seat &&
        !movePending &&
        !closed &&
        !fatal &&
        !leaving
    );

    let effectiveSelected = PLUGIN_GAMES.has(gameId) ? selectedFrom : null;
    if (!PLUGIN_GAMES.has(gameId) && (gameId === CHECKERS || gameId === CHESS || gameId === XIANGQI) && interactive) {
      if (selectedFrom) effectiveSelected = selectedFrom;
      else if (gameId === CHECKERS && Array.isArray(state.mustContinueFrom)) {
        const forced = state.mustContinueFrom;
        if (
          allLegal.some(
            (m) =>
              m &&
              Array.isArray(m.from) &&
              m.from[0] === forced[0] &&
              m.from[1] === forced[1]
          )
        ) {
          effectiveSelected = forced;
        }
      }
    }

    if (!hasState) {
      boardEl.hidden = true;
      boardEmptyEl.hidden = false;
      boardEmptyTitle.textContent = emptyTitle();
      return;
    }

    boardEl.hidden = false;
    boardEmptyEl.hidden = true;

    let effectiveRemoteDraft = null;
    if (
      isWordDuel() &&
      remoteDraft &&
      playing &&
      state &&
      typeof state === 'object' &&
      state.status !== 'finished'
    ) {
      const turnSeat = state.turn === 1 ? 1 : 0;
      if (remoteDraft.seat === turnSeat) {
        effectiveRemoteDraft = {
          seat: remoteDraft.seat,
          placements: remoteDraft.placements
        };
      }
    }

    const aiSeatList = [];
    if (gameId === 'chinese-checkers' && state && typeof state === 'object') {
      const seatCount = Number.isInteger(state.seatCount) ? state.seatCount : 2;
      const localAiGame = Boolean(tableSnapshot.singlePlayer);
      for (let i = 0; i < seatCount; i += 1) {
        if (localAiGame ? i !== 0 : isAiSeat(seatAt(i))) aiSeatList.push(i);
      }
    }
    renderBoardDOM(boardEl, gameId, {
      state,
      interactive,
      selectedFrom: effectiveSelected,
      legalMoves: interactive ? allLegal : [],
      mustContinueFrom: state.mustContinueFrom,
      previewMark: seat !== null ? pieceName(seat) : '',
      mySeat: seat,
      aiSeats: aiSeatList,
      remoteDraft: effectiveRemoteDraft,
      flagMode,
      solitaireSelected,
      onSelectSolitaire: handleSolitaireSelect,
      onSelect: handleSelect,
      onMove: submitMove
    });
  }

  function toggleFlagMode() {
    if (gameId !== GEM_MINER || fatal || closed) return;
    flagMode = !flagMode;
    renderBoard();
    renderActionBar();
    if (soloMode) renderTopline();
  }

  function restartSolo() {
    if (!soloMode || !engine || !active) return;
    resultsOpenKey = '';
    resultsDismissedKey = '';
    if (resultsModal?.isOpen()) {
      const modal = resultsModal;
      resultsModal = null;
      modal.close({ immediate: true });
    } else {
      resultsModal = null;
    }
    soloRound += 1;
    beginSoloRound(soloRound, { resetFlag: true });
    render();
  }

  function renderActionBar() {
    if (!active) return;
    if (fatal || closed) {
      ctx.shell.clearActions();
      return;
    }
    const finished = Boolean(currentFinishedKey());
    const showResults = finished && resultsDismissedKey === currentFinishedKey();
    const leaveAction = {
      id: 'leave',
      label: 'Leave',
      icon: 'leave',
      title: soloMode ? 'Back to Gem Miner lobby' : 'Leave table',
      onClick: () => ctx.navigate({ view: 'lobby', game: gameId })
    };
    const flagAction =
      gameId === GEM_MINER
        ? {
            id: 'flag',
            label: flagMode ? 'Flag: On' : 'Flag',
            className: `action-flag-btn${flagMode ? ' is-active' : ''}`,
            title: flagMode ? 'Flag mode on — tap tiles to flag' : 'Flag mode off — tap tiles to reveal',
            onClick: toggleFlagMode
          }
        : null;
    const resultsAction = showResults
      ? {
          id: 'results',
          label: 'Results',
          variant: 'primary',
          title: 'Show match results',
          onClick: () => {
            resultsDismissedKey = '';
            syncResultsModal();
            renderActionBar();
          }
        }
      : null;
    const rulesAction = {
      id: 'rules',
      label: 'Rules',
      icon: 'book',
      title: `How to play ${GAMES[gameId]?.name || gameId}`,
      onClick: () => openRulesFor(ctx, gameId)
    };

    if (soloMode) {
      const center = [];
      center.push({
        id: 'restart',
        label: 'Restart',
        icon: 'plus',
        title: 'Start a fresh minefield',
        onClick: restartSolo
      });
      if (flagAction) center.push(flagAction);
      if (resultsAction) center.push(resultsAction);
      center.push(rulesAction);
      ctx.shell.setActions({ left: [leaveAction], center, right: [] });
    } else {
      const spectatorCount = tableSnapshot?.spectatorCount || 0;
      const participantCount =
        (tableSnapshot?.occupied || 0) + (tableSnapshot?.reserved || 0) + spectatorCount;
      const center = [];
      if (flagAction) center.push(flagAction);
      if (gameId === SOLITAIRE && amHost()) {
        center.push({
          id: 'new-deal',
          label: 'New deal',
          icon: 'plus',
          title: 'Start a new solitaire deal',
          onClick: newSolitaireDeal
        });
      }
      if (PLUGIN_GAMES.has(gameId) && tableSnapshot?.singlePlayer && amHost()) {
        center.push({
          id: 'new-game',
          label: 'New game',
          icon: 'plus',
          title: 'Start a new game',
          onClick: restartLocalGame
        });
      }
      center.push({
        id: 'share',
        label: 'Share',
        icon: 'share',
        title: 'Share table link and QR code',
        onClick: openShareModal
      });
      if (resultsAction) center.push(resultsAction);
      center.push(rulesAction);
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
    const flagBtn = document.querySelector('#action-bar [data-action="flag"]');
    flagBtn?.setAttribute('aria-pressed', flagMode ? 'true' : 'false');
  }

  function maybeScheduleAi() {
    if (!active || closed || fatal || leaving || soloMode || !amHost()) {
      if (aiTimer) clearAiTimer();
      return;
    }
    if (!tableSnapshot || tableSnapshot.status !== TABLE_STATUS.PLAYING) {
      if (aiTimer) clearAiTimer();
      return;
    }
    const state = tableSnapshot.gameState;
    const localAi = LOCAL_AI_GAMES.has(gameId) && Boolean(tableSnapshot.singlePlayer);
    if (
      !state ||
      typeof state !== 'object' ||
      state.status !== 'playing' ||
      (!state.board && !PLUGIN_GAMES.has(gameId))
    ) {
      if (aiTimer) clearAiTimer();
      return;
    }
    let seatIndex;
    let difficulty;
    if (localAi) {
      if (state.turn === 0 || state.turn == null) {
        if (aiTimer) clearAiTimer();
        return;
      }
      seatIndex = state.turn;
      difficulty = LOCAL_AI_DIFFICULTY[seatIndex] || 'regular';
    } else {
      seatIndex = aiTurnSeat(state);
      if (seatIndex < 0 || !engine) {
        if (aiTimer) clearAiTimer();
        return;
      }
      const seat = seatAt(seatIndex);
      difficulty = seat?.difficulty || 'regular';
    }
    const key = aiStateKey(state);
    if (aiTimer && aiPendingKey === key) return;
    if (aiTimer || aiPendingKey) clearAiTimer();
    let delay = AI_DELAYS[difficulty] ?? AI_DELAYS.regular;
    if (gameId === 'chinese-checkers') {
      const reduced =
        (typeof document !== 'undefined' &&
          document.documentElement &&
          typeof document.documentElement.hasAttribute === 'function' &&
          document.documentElement.hasAttribute('data-reduce-motion')) ||
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      const animMs = reduced ? 0 : hopAnimationDuration(state.lastMove);
      if (animMs > 0) delay = Math.max(delay, animMs + 120);
    }
    const token = ++aiToken;
    aiPendingKey = key;
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      runAiTurn(token, key, seatIndex, difficulty);
    }, delay);
  }

  function runAiTurn(token, key, seatIndex, difficulty) {
    if (token !== aiToken) return;
    if (!active || closed || fatal || leaving || soloMode) return;
    if (!amHost() || !tableSnapshot || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    const localAi = LOCAL_AI_GAMES.has(gameId) && Boolean(tableSnapshot.singlePlayer);
    const state = tableSnapshot.gameState;
    if (!state || state.status !== 'playing' || (!state.board && !PLUGIN_GAMES.has(gameId))) return;
    if (state.turn !== seatIndex) return;
    if (aiStateKey(state) !== key) return;
    if (!localAi && !isAiSeat(seatAt(seatIndex))) return;
    if (!engine) return;

    let chosen = null;
    try {
      chosen = chooseMove(gameId, difficulty, state, seatIndex);
    } catch {
      chosen = null;
    }
    if (token !== aiToken) return;
    aiPendingKey = '';
    if (!chosen || typeof chosen !== 'object') return;

    // Re-verify nothing changed while the AI was choosing.
    if (!active || closed || fatal || leaving || !amHost()) return;
    if (!tableSnapshot || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    if (tableSnapshot.gameState !== state) return;
    if (state.status !== 'playing' || state.turn !== seatIndex) return;
    if (aiStateKey(state) !== key) return;

    let legal;
    try {
      legal = engine.legalMoves(state);
    } catch {
      return;
    }
    if (!Array.isArray(legal)) return;
    const matched = legal.find((m) => stableStringify(m) === stableStringify(chosen));
    if (!matched) return;

    let next;
    try {
      next = engine.applyMove(state, matched, seatIndex);
    } catch {
      return;
    }
    if (!next || typeof next !== 'object' || (next.board == null && !PLUGIN_GAMES.has(gameId))) return;

    selectedFrom = null;
    applyAndSendHostState(next);
  }

  function tableOutcome(state) {
    const localSeat = mySeat();
    if (soloMode) return state?.result === 'cleared' ? 'win' : 'lose';
    if (gameId === SOLITAIRE) {
      if (localSeat === null) return 'notify';
      return state?.result === 'won' ? 'win' : 'lose';
    }
    const singlePlayer = Boolean(GAMES[gameId]?.singlePlayer);
    if (singlePlayer) {
      if (localSeat === null) return 'notify';
      if (state?.winner === 0) return 'win';
      if (state?.result === 'cleared' || state?.result === 'won') return 'win';
      if (state?.result === 'lost' || state?.result === 'mine' || state?.result === 'stuck') return 'lose';
      if (state?.winner === 1) return 'lose';
      return 'notify';
    }
    if (state?.winner === 0 || state?.winner === 1) {
      if (localSeat === null) return 'notify';
      return state.winner === localSeat ? 'win' : 'lose';
    }
    if (state?.result === 'won' || state?.result === 'cleared') {
      return localSeat === null ? 'notify' : 'win';
    }
    if (state?.result === 'lost' || state?.result === 'mine' || state?.result === 'stuck') {
      return localSeat === null ? 'notify' : 'lose';
    }
    return 'notify';
  }

  function maybePlayGameSounds() {
    const state = tableSnapshot?.gameState;
    if (!tableSnapshot || !state || typeof state !== 'object') return;
    const finished =
      tableSnapshot.status === TABLE_STATUS.FINISHED || state.status === 'finished';
    const finishedKey = finished ? currentFinishedKey() : '';
    const moveKey = `${state.round ?? 1}:${state.moveCount ?? ''}`;
    if (!soundBaselineSet) {
      soundBaselineSet = true;
      soundMoveKey = moveKey;
      soundFinishedKey = finished ? finishedKey : '';
      soundWasFinished = finished;
      return;
    }
    if (finished) {
      if (finishedKey && finishedKey !== soundFinishedKey) {
        playSound(tableOutcome(state));
      }
      soundFinishedKey = finishedKey;
      soundWasFinished = true;
      soundMoveKey = moveKey;
      return;
    }
    if (soundWasFinished) {
      soundWasFinished = false;
      soundFinishedKey = '';
    }
    const prevMove = soundMoveKey;
    soundMoveKey = moveKey;
    if (
      gameId !== 'chinese-checkers' &&
      prevMove &&
      moveKey !== prevMove &&
      state.status === 'playing'
    ) {
      const [prevRound, prevCount] = prevMove.split(':');
      const [nextRound, nextCount] = moveKey.split(':');
      if (prevRound === nextRound && prevCount !== nextCount) playSound('move');
    }
  }

  function render() {
    if (!active) return;
    maybePlayGameSounds();
    tableLayout.hidden = false;
    tableLayout.classList.toggle('is-custom-layout', PLUGIN_GAMES.has(gameId));
    if (promotionModal?.isOpen()) {
      const state = tableSnapshot?.gameState;
      if (
        !state ||
        state.status !== 'playing' ||
        tableSnapshot?.status !== TABLE_STATUS.PLAYING ||
        mySeat() === null ||
        state.turn !== mySeat()
      ) {
        closePromotionModal(true);
      }
    }
    renderTopline();
    renderBoard();
    maybeRecordResult();
    syncParticipantsDrawer();
    syncChooser();
    syncResultsModal();
    renderActionBar();
    maybeScheduleAi();
    scheduleFit();
  }

  /* ------------------------------ Share modal ---------------------------- */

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
    if (!isGameId(gameId) || !tableId) return;
    if (shareModal?.isOpen()) return;
    const shareUrl = tableShareUrl(gameId, tableId);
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
          <div class="share-link-row">
            <input id="share-link-input" class="share-input" type="text" readonly value="${escAttr(shareUrl)}" aria-label="Table link" data-autofocus>
            <button type="button" class="btn btn-secondary btn-small" id="share-copy-btn">${icon('copy')}<span>Copy</span></button>
          </div>
          <div class="share-qr" id="share-qr"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-overlay-close>Close</button>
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
    shareModal.panel.querySelectorAll('[data-overlay-close]').forEach((btn) => {
      btn.addEventListener('click', () => shareModal?.close());
    });
  }

  /* --------------------------- Participants drawer ----------------------- */

  function participantsMarkup() {
    if (!tableSnapshot) return '<p class="drawer-empty">No participants yet</p>';
    const seats = [0, 1].map((index) => {
      const seat = seatAt(index);
      const role = index === 0 ? 'Host' : 'Guest';
      if (!seat) {
        return `<li class="drawer-person"><span class="person-dot seat-${index}"></span><span class="person-info"><strong>Open seat</strong><span class="badge badge-available">${role}</span></span></li>`;
      }
      const ai = isAiSeat(seat);
      const tags = [];
      if (ai) {
        tags.push(aiLabel(seat));
      } else {
        tags.push(role);
      }
      if (seat.reserved) tags.push('Reserved');
      if (!ai && seat.sessionId === you?.sessionId && !seat.reserved) tags.push('You');
      const avatar = seatPortrait(seat, {
        size: 30,
        className: 'drawer-avatar',
        state: seat.reserved ? 'joining' : 'idle'
      });
      const tagClass = ai ? 'mini-tag mini-tag-ai' : 'mini-tag';
      return `<li class="drawer-person${ai ? ' is-ai' : ''}">${avatar}<span class="person-info"><strong>${esc(seat.nickname || 'Player')}</strong><span class="drawer-tags">${tags.map((t) => `<span class="${tagClass}">${esc(t)}</span>`).join('')}</span></span></li>`;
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
    if (participantsDrawer?.isOpen()) return;
    participantsDrawer = ctx.ui.openDrawer({
      side: 'right',
      title: 'Participants',
      body: participantsMarkup(),
      className: 'participants-drawer',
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

  /* ----------------------------- Visitor chooser ------------------------- */

  function chooserMarkup() {
    const seatIdx = joinableSeat();
    return `
      <div class="chooser-body">
        ${chooserError ? `<p class="chooser-error" role="alert">${esc(chooserError)}</p>` : ''}
        <div class="modal-actions">
          ${
            seatIdx !== null
              ? `<button type="button" class="btn btn-primary" data-chooser-seat data-autofocus ${seatRequestPending ? 'disabled' : ''}>${
                  seatRequestPending === 'join' ? 'Joining…' : `Take ${pieceName(seatIdx)} seat`
                }</button>`
              : ''
          }
          <button type="button" class="btn btn-secondary" data-chooser-watch ${seatRequestPending ? 'disabled' : ''} ${
            seatIdx === null ? 'data-autofocus' : ''
          }>${seatRequestPending === 'watch' ? 'Watching…' : 'Watch'}</button>
        </div>
      </div>`;
  }

  function syncChooser() {
    const shouldShow = Boolean(
      active && selfRole === ROLES.VISITOR && !closed && !fatal && tableSnapshot
    );
    if (!shouldShow) {
      if (chooserModal?.isOpen()) chooserModal.close({ immediate: true });
      chooserModal = null;
      return;
    }
    const seatIdx = joinableSeat();
    const title = seatIdx !== null ? 'Open seat' : 'Seats full';
    if (!chooserModal?.isOpen()) {
      chooserModal = ctx.ui.openModal({
        title,
        dismissible: false,
        backdropClose: false,
        className: 'chooser-modal',
        body: chooserMarkup(),
        onClose: () => {
          chooserModal = null;
        }
      });
      chooserModal.panel.addEventListener('click', (event) => {
        if (event.target.closest('[data-chooser-seat]')) handleJoinSeat();
        else if (event.target.closest('[data-chooser-watch]')) handleWatch();
      });
    } else {
      chooserModal.setTitle(title);
      chooserModal.setBody(chooserMarkup());
    }
  }

  function handleJoinSeat() {
    if (closed || fatal || leaving || !tableSnapshot || !you) return;
    if (selfRole !== ROLES.VISITOR || seatRequestPending) return;
    if (joinableSeat() === null) return;
    chooserError = '';
    seatRequestPending = 'join';
    if (!ctx.wire.sendTable({ type: TABLE_IN.TAKE_SEAT })) {
      seatRequestPending = null;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    if (chooserModal?.isOpen()) chooserModal.setBody(chooserMarkup());
    scheduleSeatRequestTimeout();
  }

  function handleWatch() {
    if (closed || fatal || leaving || !tableSnapshot || !you) return;
    if (selfRole !== ROLES.VISITOR || seatRequestPending) return;
    chooserError = '';
    seatRequestPending = 'watch';
    if (!ctx.wire.sendTable({ type: TABLE_IN.WATCH })) {
      seatRequestPending = null;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    if (chooserModal?.isOpen()) chooserModal.setBody(chooserMarkup());
    scheduleSeatRequestTimeout();
  }

  function scheduleSeatRequestTimeout() {
    clearTimeout(seatRequestTimer);
    seatRequestTimer = window.setTimeout(() => {
      if (!seatRequestPending) return;
      seatRequestPending = null;
      if (chooserModal?.isOpen()) chooserModal.setBody(chooserMarkup());
      syncChooser();
    }, TIMEOUTS.seat);
  }

  /* ------------------------------ Result modal --------------------------- */

  function resultsPortraitsMarkup() {
    const state = tableSnapshot?.gameState;
    const finished = Boolean(
      tableSnapshot &&
        (tableSnapshot.status === TABLE_STATUS.FINISHED || state?.status === 'finished')
    );
    const winner = state && (state.winner === 0 || state.winner === 1) ? state.winner : null;
    const people = [];
    if (soloMode) {
      const identity = selfIdentity();
      const seat = { sessionId: identity.sessionId || 'solo', nickname: identity.nickname || 'You', avatarRecipe: identity.avatarRecipe };
      people.push({ seat, index: 0, name: seat.nickname });
    } else {
      for (const index of [0, 1]) {
        const seat = seatAt(index);
        if (seat && !seat.reserved) people.push({ seat, index, name: seat.nickname || seatName(index) });
      }
    }
    if (!people.length) return '';
    const items = people
      .map(({ seat, index, name }) => {
        let motion = 'idle';
        if (finished) {
          if (soloMode) motion = state?.result === 'cleared' ? 'win' : 'loss';
          else if (gameId === SOLITAIRE) motion = state?.result === 'won' ? 'win' : 'loss';
          else if (winner !== null) motion = winner === index ? 'win' : 'loss';
          else if (GAMES[gameId]?.singlePlayer) motion = state?.winner === 0 ? 'win' : 'loss';
          else if (state?.result === 'won' || state?.result === 'cleared') motion = 'win';
          else if (state?.result === 'lost' || state?.result === 'mine' || state?.result === 'stuck') motion = 'loss';
        }
        return `<span class="results-person"><span class="results-portrait">${seatPortrait(seat, { size: 56, className: 'results-avatar', state: motion })}</span><span class="results-person-name">${esc(name)}</span></span>`;
      })
      .join('');
    return `<div class="results-portraits" aria-hidden="true">${items}</div>`;
  }

  function maybeRecordResult() {
    if (!tableSnapshot || !you || selfRole === ROLES.VISITOR || soloMode) return;
    const state = tableSnapshot.gameState;
    if (!state) return;
    const finished = tableSnapshot.status === TABLE_STATUS.FINISHED || state.status === 'finished';
    if (!finished) return;
    if (gameId === SOLITAIRE) return;
    const me = mySeat();
    if (me === null) return;
    const aiSeats = [0, 1].map((i) => seatAt(i)).filter((s) => s && !s.reserved && isAiSeat(s));
    if (aiSeats.length !== 1) return;
    const opponent = aiSeats[0];
    const opponentId =
      opponent.opponentId ||
      (typeof opponent.sessionId === 'string' && opponent.sessionId.startsWith('ai:')
        ? opponent.sessionId.slice(3)
        : '') ||
      opponent.sessionId;
    if (!opponentId) return;
    let outcome = 'draw';
    if (state.winner === 0 || state.winner === 1) outcome = state.winner === me ? 'win' : 'loss';
    else if (state.result === 'won' || state.result === 'cleared') outcome = 'win';
    else if (state.result === 'lost' || state.result === 'mine' || state.result === 'stuck') outcome = 'loss';
    const key = currentFinishedKey();
    recordResult(gameId, opponentId, outcome, {
      matchKey: `${tableId || 'local'}:${key}`
    });
  }

  function resultsMarkup() {
    if (!tableSnapshot) return '';
    const state = tableSnapshot.gameState;
    const seat = mySeat();
    if (soloMode) {
      const cleared = state?.result === 'cleared';
      const title = cleared ? 'You cleared the minefield!' : 'Boom — you hit a mine';
      const detail = cleared
        ? `All ${state?.safeTotal ?? 54} gems secured in ${state?.moveCount ?? 0} moves`
        : `Mine hit after ${state?.revealedSafe ?? 0} safe tiles`;
      return `
        <div class="results-body">
          <h3 class="results-title" id="results-title">${esc(title)}</h3>
          ${resultsPortraitsMarkup()}
          <p class="results-detail">${esc(detail)}</p>
          <div class="results-actions">
            <button type="button" class="btn btn-primary" data-rematch data-solo-playagain data-autofocus>Play again</button>
            <button type="button" class="btn btn-secondary" data-results-close>View board</button>
          </div>
        </div>`;
    }
    if (gameId === SOLITAIRE) {
      const won = state?.result === 'won';
      const seatIdx = mySeat();
      const title = won
        ? seatIdx !== null
          ? 'You win!'
          : `${seatName(0)} wins!`
        : seatIdx !== null
          ? 'No moves left'
          : 'Deal stuck';
      const detail = won ? 'All 52 cards placed on the foundations.' : 'No legal moves remain.';
      const actions =
        seatIdx !== null
          ? `<button type="button" class="btn btn-primary" data-rematch data-autofocus>New deal</button><button type="button" class="btn btn-secondary" data-results-close>View board</button>`
          : `<button type="button" class="btn btn-secondary" data-results-close data-autofocus>View board</button>`;
      return `
        <div class="results-body">
          <h3 class="results-title" id="results-title">${esc(title)}</h3>
          ${resultsPortraitsMarkup()}
          <p class="results-detail">${esc(detail)}</p>
          <div class="results-actions">${actions}</div>
        </div>`;
    }
    if (
      gameId === 'chinese-checkers' &&
      tableSnapshot.singlePlayer &&
      seat !== null
    ) {
      const winners = Array.isArray(state?.winningSeats) ? state.winningSeats : [];
      const placements = Array.isArray(state?.placements) ? state.placements : [];
      const myPlace = Number.isInteger(placements[seat]) ? placements[seat] : null;
      const won = myPlace === 1 || (myPlace === null && winners.includes(seat));
      const label = state?.winnerLabel || (won ? 'You win!' : 'AI wins');
      const ordinal = (value) => {
        const n = Number(value);
        if (!Number.isFinite(n)) return '';
        const mod100 = Math.abs(n) % 100;
        const suffix =
          mod100 >= 11 && mod100 <= 13
            ? 'th'
            : { 1: 'st', 2: 'nd', 3: 'rd' }[Math.abs(n) % 10] || 'th';
        return `${n}${suffix}`;
      };
      const standings = Array.isArray(state?.standings) ? state.standings : [];
      const standingsText = standings
        .slice()
        .sort((a, b) => a.place - b.place)
        .map((entry) => {
          const names = (Array.isArray(entry.seats) ? entry.seats : [])
            .map((s) => `${CC_SEAT_NAMES[s] || `Seat ${s + 1}`}${s === seat ? ' (You)' : ' (AI)'}`)
            .join(' & ');
          return `${ordinal(entry.place)} ${names || entry.label || ''}`.trim();
        })
        .join(' · ');
      const title = won
        ? 'You win!'
        : myPlace !== null
          ? `You finished ${ordinal(myPlace)}`
          : label;
      const pegs = Number.isInteger(state?.pegs) ? state.pegs : 10;
      const detail = standingsText
        ? standingsText
        : won
          ? state?.teams
            ? 'Your team brought every peg home.'
            : `All ${pegs} pegs reached the far triangle.`
          : `${label}.`;
      const actions = amHost()
        ? `<button type="button" class="btn btn-primary" data-rematch data-autofocus>Play again</button><button type="button" class="btn btn-secondary" data-results-close>View board</button>`
        : `<button type="button" class="btn btn-secondary" data-results-close data-autofocus>View board</button>`;
      return `
        <div class="results-body">
          <h3 class="results-title" id="results-title">${esc(title)}</h3>
          ${resultsPortraitsMarkup()}
          <p class="results-detail">${esc(detail)}</p>
          <div class="results-actions">${actions}</div>
        </div>`;
    }
    if (PLUGIN_GAMES.has(gameId) && GAMES[gameId]?.singlePlayer && seat !== null) {
      const won = state?.winner === 0;
      const result = state?.result;
      const title = won ? 'You win!' : result === 'stuck' ? 'No moves left' : 'Out of tries';
      const detail = won
        ? esc(state?.winDetail || `${GAMES[gameId].name} cleared!`)
        : esc(state?.loseDetail || `The ${GAMES[gameId].name} challenge ended.`);
      const actions = amHost()
        ? `<button type="button" class="btn btn-primary" data-rematch data-autofocus>New game</button><button type="button" class="btn btn-secondary" data-results-close>View board</button>`
        : `<button type="button" class="btn btn-secondary" data-results-close data-autofocus>View board</button>`;
      return `
        <div class="results-body">
          <h3 class="results-title" id="results-title">${title}</h3>
          ${resultsPortraitsMarkup()}
          <p class="results-detail">${detail}</p>
          <div class="results-actions">${actions}</div>
        </div>`;
    }
    const winner = state && (state.winner === 0 || state.winner === 1) ? state.winner : null;
    let title = 'Draw';
    let detail = '';
    if (winner !== null) {
      const winnerName = seatName(winner);
      const winnerSeat = seatAt(winner);
      const winnerAI = isAiSeat(winnerSeat) && !winnerSeat?.reserved;
      const aiTag = winnerAI ? ` (${aiLabel(winnerSeat)})` : '';
      const otherSeat = 1 - winner;
      const otherSeatData = seatAt(otherSeat);
      const otherIsAI = isAiSeat(otherSeatData) && !otherSeatData?.reserved;
      const aiOpponentTag = otherIsAI ? ` vs ${seatName(otherSeat)} (${aiLabel(otherSeatData)})` : '';
      const piece = pieceName(winner);
      if (gameId === GEM_MINER && state?.result === 'mine') {
        detail = `${esc(seatName(otherSeat))} hit a mine — ${esc(winnerName)}${esc(aiTag)} wins`;
      } else if (gameId === GEM_MINER && state?.result === 'cleared') {
        detail = `${esc(winnerName)}${esc(aiTag)} cleared the minefield${esc(aiOpponentTag)}`;
      } else {
        detail = `${esc(winnerName)}${esc(aiTag)} wins as ${esc(piece)}${esc(aiOpponentTag)}`;
      }
      if (seat !== null) title = winner === seat ? 'You win!' : 'You lose';
      else title = `${winnerName} wins!`;
    }
    const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
    const voteSet = new Set(votes);
    let controls = '';
    if (seat !== null) {
      const otherSeat = 1 - seat;
      const other = seatAt(otherSeat);
      const otherIsAI = isAiSeat(other) && !other?.reserved;
      const otherVoted = otherIsAI
        ? true
        : Boolean(other && !other.reserved && voteSet.has(other.sessionId));
      const iVoted = voteSet.has(you.sessionId);
      let waitText = '';
      if (iVoted) waitText = otherVoted ? 'Starting…' : `Waiting for ${esc(seatName(otherSeat))}`;
      else if (otherVoted && !otherIsAI) waitText = `${esc(seatName(otherSeat))} wants a rematch`;
      controls = `
        <div class="results-actions">
          <button type="button" class="btn btn-primary" data-rematch ${iVoted || rematchPending ? 'disabled' : ''}>
            ${rematchPending && !iVoted ? 'Sending…' : iVoted ? 'Rematch requested' : 'Rematch'}
          </button>
          <button type="button" class="btn btn-secondary" data-results-close data-autofocus>View board</button>
        </div>
        ${waitText ? `<p class="results-wait">${waitText}</p>` : ''}`;
    } else {
      controls = `
        <div class="results-actions">
          <button type="button" class="btn btn-secondary" data-results-close data-autofocus>View board</button>
        </div>
        <p class="results-wait">${votes.length > 0 ? 'Rematch vote in progress' : 'Waiting for players'}</p>`;
    }
    return `
      <div class="results-body">
        <h3 class="results-title" id="results-title">${esc(title)}</h3>
        ${resultsPortraitsMarkup()}
        ${detail ? `<p class="results-detail">${detail}</p>` : ''}
        ${controls}
      </div>`;
  }

  function syncResultsModal() {
    const key = currentFinishedKey();
    const visible = Boolean(
      active &&
        !closed &&
        !fatal &&
        tableSnapshot &&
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
      }
      return;
    }
    if (resultsModal?.isOpen()) {
      if (resultsOpenKey !== key) {
        // New result; update content in place.
        resultsOpenKey = key;
      }
      resultsModal.setBody(resultsMarkup());
      hydratePortraits(resultsModal.panel);
      return;
    }
    resultsOpenKey = key;
    resultsModal = ctx.ui.openModal({
      title: '',
      body: resultsMarkup(),
      className: 'results-modal',
      layerClass: 'results-layer',
      dismissible: true,
      backdropClose: true,
      ariaLabel: 'Match results',
      onClose: () => {
        const openKey = resultsOpenKey;
        resultsModal = null;
        resultsOpenKey = '';
        if (openKey && openKey === currentFinishedKey()) {
          resultsDismissedKey = openKey;
        }
        if (active) renderActionBar();
      }
    });
    hydratePortraits(resultsModal.panel);
    resultsModal.panel.addEventListener('click', (event) => {
      if (event.target.closest('[data-rematch]')) handleRematchVote();
      else if (event.target.closest('[data-results-close]')) resultsModal?.close();
    });
  }

  /* ------------------------------- Actions ------------------------------- */

  function handleSolitaireSelect(source) {
    if (closed || fatal || leaving || !tableSnapshot || !you) return;
    if (gameId !== SOLITAIRE) return;
    const state = tableSnapshot.gameState;
    if (!state || state.status !== 'playing' || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    solitaireSelected = typeof source === 'string' && source ? source : null;
    renderBoard();
  }

  function handleSelect(value) {
    if (closed || fatal || leaving || !tableSnapshot || !you || !engine) return;
    if (mySeat() === null) return;
    const state = tableSnapshot.gameState;
    if (!state || state.status !== 'playing' || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    if (PLUGIN_GAMES.has(gameId)) {
      selectedFrom = value ?? null;
      if (isWordDuel()) {
        const placements =
          selectedFrom && typeof selectedFrom === 'object' && Array.isArray(selectedFrom.placements)
            ? selectedFrom.placements
            : [];
        sendLocalDraft(placements);
      }
      renderBoard();
      return;
    }
    selectedFrom = Array.isArray(value) && value.length === 2 ? [value[0], value[1]] : null;
    renderBoard();
  }

  function applyAndSendHostState(next) {
    closePromotionModal(true);
    tableSnapshot = {
      ...tableSnapshot,
      gameState: next,
      status: next.status === 'finished' ? TABLE_STATUS.FINISHED : TABLE_STATUS.PLAYING
    };
    if (next.status === 'finished') nextRound = (next.round ?? 1) + 1;
    selectedFrom = null;
    if (gameId === SOLITAIRE) solitaireSelected = null;
    if (PLUGIN_GAMES.has(gameId)) selectedFrom = null;
    clearLocalDraft();
    render();
    if (!ctx.wire.sendTable({ type: TABLE_IN.STATE, state: next })) {
      ctx.ui.toast('Connection lost — move not sent.', { tone: 'error' });
    }
  }

  function sameCoord(a, b) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a[0] === b[0] &&
      a[1] === b[1]
    );
  }

  function candidateMoves(legal, move) {
    if (!move || typeof move !== 'object') return [];
    if (typeof move.promotion === 'string') {
      const key = stableStringify(move);
      return legal.filter((m) => stableStringify(m) === key);
    }
    if (Array.isArray(move.from) && Array.isArray(move.to)) {
      return legal.filter(
        (m) => m && sameCoord(m.from, move.from) && sameCoord(m.to, move.to)
      );
    }
    const key = stableStringify(move);
    return legal.filter((m) => stableStringify(m) === key);
  }

  function openPromotionChooser(candidates) {
    closePromotionModal(true);
    const seat = mySeat();
    const glyphs = PROMOTION_GLYPHS[seat === 1 ? 1 : 0] || PROMOTION_GLYPHS[0];
    const buttons = PROMOTION_ORDER.map((p) => candidates.find((m) => m.promotion === p))
      .filter(Boolean)
      .map((m) => {
        const p = m.promotion;
        const label = PROMOTION_LABELS[p] || p;
        return `<button type="button" class="btn btn-secondary promotion-choice" data-promotion="${esc(p)}" aria-label="Promote to ${esc(label)}"><span class="promotion-glyph" aria-hidden="true">${glyphs[p] || ''}</span><span class="promotion-name">${esc(label)}</span></button>`;
      })
      .join('');
    promotionModal = ctx.ui.openModal({
      title: 'Promote pawn',
      className: 'promotion-modal',
      dismissible: true,
      backdropClose: true,
      ariaLabel: 'Choose promotion piece',
      body: `
        <div class="promotion-body">
          <p class="promotion-hint">Choose a piece for your pawn.</p>
          <div class="promotion-choices">${buttons}</div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-promotion-cancel>Cancel</button>
          </div>
        </div>`,
      onClose: () => {
        promotionModal = null;
      }
    });
    promotionModal.panel.addEventListener('click', (event) => {
      if (event.target.closest('[data-promotion-cancel]')) {
        promotionModal?.close();
        return;
      }
      const choice = event.target.closest('[data-promotion]');
      if (!choice) return;
      const p = choice.getAttribute('data-promotion');
      const chosen = candidates.find((m) => m.promotion === p);
      if (!chosen) return;
      const modal = promotionModal;
      promotionModal = null;
      modal?.close({ immediate: true });
      submitMove(chosen);
    });
  }

  function submitMove(move) {
    if (closed || fatal || leaving || !tableSnapshot || !you || !engine) return;
    const state = tableSnapshot.gameState;
    if (!state || state.status !== 'playing' || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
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
    const candidates = candidateMoves(legal, move);
    if (!candidates.length) return;
    if (candidates.length > 1 && candidates.some((m) => typeof m.promotion === 'string')) {
      openPromotionChooser(candidates);
      return;
    }
    const matched = candidates[0];

    if (soloMode) {
      if (seat !== 0) return;
      let next;
      try {
        next = engine.applyMove(state, matched, 0);
      } catch {
        return;
      }
      if (!next || typeof next !== 'object' || (next.board == null && next.game !== SOLITAIRE && !PLUGIN_GAMES.has(gameId))) return;
      tableSnapshot = {
        ...tableSnapshot,
        gameState: next,
        status: next.status === 'finished' ? TABLE_STATUS.FINISHED : TABLE_STATUS.PLAYING
      };
      selectedFrom = null;
      clearLocalDraft();
      render();
      return;
    }

    if (seat === 0) {
      if (!amHost()) return;
      let next;
      try {
        next = engine.applyMove(state, matched, 0);
      } catch {
        return;
      }
      if (!next || typeof next !== 'object' || (next.board == null && next.game !== SOLITAIRE && !PLUGIN_GAMES.has(gameId))) return;
      applyAndSendHostState(next);
      return;
    }

    if (selfRole !== ROLES.GUEST) return;
    selectedFrom = null;
    clearLocalDraft();
    movePending = true;
    renderBoard();
    if (!ctx.wire.sendTable({ type: TABLE_IN.MOVE_REQUEST, move: matched })) {
      movePending = false;
      clearTimeout(movePendingTimer);
      ctx.ui.toast('Still connecting — move not sent.', { tone: 'error' });
      renderBoard();
      return;
    }
    clearTimeout(movePendingTimer);
    movePendingTimer = window.setTimeout(() => {
      if (!movePending) return;
      movePending = false;
      if (!closed && active) renderBoard();
    }, TIMEOUTS.move);
  }

  function handleMoveRequest(msg) {
    if (closed || fatal || leaving || !tableSnapshot || !you || !engine) return;
    if (!amHost()) return;
    const state = tableSnapshot.gameState;
    if (!state || state.status !== 'playing' || tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    if (state.turn !== 1) return;
    const guest = seatAt(1);
    if (!guest || guest.reserved || guest.sessionId !== msg.fromSessionId) return;
    if (msg.fromSessionId === you.sessionId) return;
    if (!msg.move || typeof msg.move !== 'object') return;
    let legal;
    try {
      legal = engine.legalMoves(state);
    } catch {
      return;
    }
    if (!Array.isArray(legal)) return;
    const matched = legal.find((m) => stableStringify(m) === stableStringify(msg.move));
    if (!matched) return;
    let next;
    try {
      next = engine.applyMove(state, matched, 1);
    } catch {
      return;
    }
    if (!next || typeof next !== 'object' || (next.board == null && !PLUGIN_GAMES.has(gameId))) return;
    applyAndSendHostState(next);
  }

  function handleRematchVote() {
    if (closed || fatal || leaving || !tableSnapshot || mySeat() === null) return;
    if (tableSnapshot.status !== TABLE_STATUS.FINISHED) return;
    if (soloMode) {
      restartSolo();
      return;
    }
    if (gameId === SOLITAIRE) {
      if (amHost()) newSolitaireDeal();
      return;
    }
    if (tableSnapshot.singlePlayer && PLUGIN_GAMES.has(gameId)) {
      if (amHost()) restartLocalGame();
      return;
    }
    const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
    if (votes.includes(you.sessionId) || rematchPending) return;
    rematchPending = true;
    syncResultsModal();
    if (!ctx.wire.sendTable({ type: TABLE_IN.REMATCH_VOTE })) {
      rematchPending = false;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      syncResultsModal();
      return;
    }
    clearTimeout(rematchTimer);
    rematchTimer = window.setTimeout(() => {
      if (!rematchPending) return;
      rematchPending = false;
      if (!closed && active) syncResultsModal();
    }, TIMEOUTS.rematch);
  }

  function restartLocalGame() {
    if (!active || !amHost() || !engine || closed || fatal) return;
    if (!tableSnapshot?.singlePlayer) return;
    const prevRound = tableSnapshot?.gameState?.round ?? nextRound ?? 1;
    const localOptions =
      gameId === 'chinese-checkers'
        ? tableSnapshot.options || tableSnapshot.gameState?.options || {}
        : null;
    let fresh;
    try {
      fresh = localOptions
        ? engine.createState(prevRound + 1, localOptions)
        : engine.createState(prevRound + 1);
    } catch {
      fresh = null;
    }
    if (!fresh || typeof fresh !== 'object') return;
    nextRound = prevRound + 1;
    resultsOpenKey = '';
    resultsDismissedKey = '';
    selectedFrom = null;
    clearLocalDraft();
    applyAndSendHostState(fresh);
  }

  function newSolitaireDeal() {
    if (!active || gameId !== SOLITAIRE || !amHost() || !engine || closed || fatal) return;
    const prevRound = tableSnapshot?.gameState?.round ?? nextRound ?? 1;
    const opts = tableSnapshot?.gameState?.options || tableSnapshot?.options || {};
    let fresh;
    try {
      fresh = engine.createState(prevRound + 1, opts);
    } catch {
      fresh = null;
    }
    if (!fresh || typeof fresh !== 'object') return;
    nextRound = prevRound + 1;
    resultsOpenKey = '';
    resultsDismissedKey = '';
    solitaireSelected = null;
    clearLocalDraft();
    applyAndSendHostState(fresh);
  }

  function maybeInitHostState() {
    if (!tableSnapshot || !you || !engine || closed || fatal) return;
    if (!amHost()) return;
    if (tableSnapshot.status !== TABLE_STATUS.PLAYING) return;
    const state = tableSnapshot.gameState;
    const valid = Boolean(
      state &&
        typeof state === 'object' &&
        (state.board != null || gameId === SOLITAIRE || PLUGIN_GAMES.has(gameId)) &&
        state.status !== 'finished' &&
        (!state.game || state.game === gameId)
    );
    if (valid) return;
    if (initInFlight) {
      if ((state === null || state === undefined) && pendingInitState) {
        tableSnapshot = { ...tableSnapshot, gameState: pendingInitState };
      }
      return;
    }
    let fresh;
    try {
      fresh =
        gameId === SOLITAIRE || gameId === 'chinese-checkers'
          ? engine.createState(nextRound, tableSnapshot.options || {})
          : engine.createState(nextRound);
    } catch {
      fresh = null;
    }
    if (!fresh || typeof fresh !== 'object' || (fresh.board == null && gameId !== SOLITAIRE && !PLUGIN_GAMES.has(gameId))) return;
    initInFlight = true;
    pendingInitState = fresh;
    if (!ctx.wire.sendTable({ type: TABLE_IN.STATE, state: fresh })) {
      initInFlight = false;
      pendingInitState = null;
      return;
    }
    tableSnapshot = {
      ...tableSnapshot,
      gameState: fresh,
      status: fresh.status === 'finished' ? TABLE_STATUS.FINISHED : TABLE_STATUS.PLAYING
    };
    selectedFrom = null;
  }

  /* ----------------------------- Status overlays ------------------------- */

  function clearConnectionStatus() {
    if (connectionStatus) {
      const handle = connectionStatus;
      connectionStatus = null;
      handle.close({ immediate: true });
    }
  }

  function showConnectionInterrupted() {
    if (connectionStatus) return;
    connectionStatus = ctx.ui.showStatus({
      id: 'table-connection',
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
                    onClick: () => {
                      leavingSent = true;
                      leaving = true;
                      ctx.navigate(
                        { view: 'lobby', game: isGameId(gameId) ? gameId : null },
                        { skipGuard: true }
                      );
                    }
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
          onClick: () => {
            leavingSent = true;
            leaving = true;
            ctx.navigate(
              { view: 'lobby', game: isGameId(gameId) ? gameId : null },
              { skipGuard: true }
            );
          }
        }
      ]
    });
  }

  function showFatal(title, message) {
    fatal = true;
    clearAiTimer();
    closeViewModals();
    clearConnectionStatus();
    ctx.shell.clearActions();
    ctx.ui.showStatus({
      id: 'table-fatal',
      title,
      message,
      actions: [
        {
          label: 'Back to lobby',
          variant: 'primary',
          onClick: () =>
            ctx.navigate(
              { view: 'lobby', game: isGameId(gameId) ? gameId : null },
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
    clearAiTimer();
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
      id: 'table-closed',
      title,
      message,
      actions: [
        {
          label: 'Back to lobby',
          variant: 'primary',
          onClick: () =>
            ctx.navigate(
              { view: 'lobby', game: isGameId(gameId) ? gameId : null },
              { skipGuard: true }
            )
        }
      ]
    });
  }

  /* ------------------------------- Messages ------------------------------ */

  function handleTableState(msg) {
    if (!active || closed || fatal || leaving) return;
    const nextTable = msg.table;
    const nextYou = msg.you;
    if (!nextTable || typeof nextTable !== 'object' || !nextYou || typeof nextYou !== 'object') return;
    if (!ROLES_SET.has(nextYou.role)) return;
    tableSnapshot = nextTable;
    you = nextYou;
    selfRole = nextYou.role;

    clearConnectionStatus();
    reconnecting = false;
    seatRequestPending = null;
    clearTimeout(seatRequestTimer);
    movePending = false;
    clearTimeout(movePendingTimer);
    chooserError = '';
    if (tableSnapshot.status !== TABLE_STATUS.FINISHED) {
      rematchPending = false;
      clearTimeout(rematchTimer);
      const finishedKey = resultsOpenKey || resultsDismissedKey;
      if (finishedKey) {
        resultsDismissedKey = '';
        resultsOpenKey = '';
      }
    }
    const votes = Array.isArray(tableSnapshot.rematchVotes) ? tableSnapshot.rematchVotes : [];
    if (tableSnapshot.status !== TABLE_STATUS.FINISHED || votes.includes(you.sessionId)) {
      rematchPending = false;
      clearTimeout(rematchTimer);
    }

    const isPlaying = tableSnapshot.status === TABLE_STATUS.PLAYING;
    const state = tableSnapshot.gameState;
    if (isPlaying && (state === null || state === undefined) && initInFlight && pendingInitState) {
      tableSnapshot = { ...tableSnapshot, gameState: pendingInitState };
    } else {
      initInFlight = false;
      pendingInitState = null;
    }

    if (selfRole !== ROLES.HOST && selfRole !== ROLES.GUEST) {
      selectedFrom = null;
    } else if (tableSnapshot.status !== TABLE_STATUS.PLAYING || !tableSnapshot.gameState) {
      selectedFrom = null;
    }
    if (gameId === SOLITAIRE) solitaireSelected = null;
    if (PLUGIN_GAMES.has(gameId)) selectedFrom = null;

    const nextDraftStateKey = currentDraftStateKey();
    if (nextDraftStateKey !== draftStateKey) {
      draftStateKey = nextDraftStateKey;
      remoteDraft = null;
      localDraftKey = '';
    }

    if (requestedMode === 'watch' && selfRole === ROLES.VISITOR && !autoWatchSent) {
      autoWatchSent = true;
      seatRequestPending = 'watch';
      if (!ctx.wire.sendTable({ type: TABLE_IN.WATCH })) seatRequestPending = null;
      else scheduleSeatRequestTimeout();
    }
    if (requestedMode === 'join' && selfRole === ROLES.VISITOR && !joinNoticeShown) {
      joinNoticeShown = true;
      chooserError = joinableSeat() !== null ? 'Seat unavailable.' : 'Seats full.';
    }

    const gameName = GAMES[gameId]?.name || 'Table';
    const number = tableSnapshot.number;
    ctx.shell.setContextTitle(number != null ? `${gameName} · Table ${number}` : gameName);
    document.title = number != null ? `${gameName} · Table ${number} — Lodalite` : `${gameName} — Lodalite`;

    maybeInitHostState();
    if (tableSnapshot.gameState?.status === 'finished') {
      nextRound = (tableSnapshot.gameState.round ?? 1) + 1;
    }
    render();
  }

  function handleDraft(msg) {
    if (!active || closed || fatal || leaving) return;
    if (!isWordDuel() || !tableSnapshot) return;
    if (msg.game && msg.game !== gameId) return;
    if (!you || msg.fromSessionId === you.sessionId) return;
    const state = tableSnapshot.gameState;
    if (
      !state ||
      typeof state !== 'object' ||
      state.status !== 'playing' ||
      tableSnapshot.status !== TABLE_STATUS.PLAYING
    ) {
      return;
    }
    const seat = msg.seat === 0 || msg.seat === 1 ? msg.seat : null;
    if (seat === null || seat === mySeat()) return;
    const turn = state.turn === 1 ? 1 : 0;
    if (seat !== turn) return;
    if (!Array.isArray(msg.placements) || msg.placements.length > 7) return;
    const placements = normalizeDraftPlacements(msg.placements);
    if (placements.length === 0) {
      if (remoteDraft === null) return;
      remoteDraft = null;
      renderBoard();
      return;
    }
    remoteDraft = { seat, placements };
    renderBoard();
  }

  function handleServerError(msg) {
    if (!active) return;
    const code = typeof msg.code === 'string' ? msg.code : '';
    const message =
      typeof msg.message === 'string' && msg.message.trim() ? msg.message.trim() : 'Something went wrong.';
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
    if (code === ERRORS.SEAT_UNAVAILABLE || code === ERRORS.ALREADY_SEATED || code === ERRORS.NOT_INVITED) {
      seatRequestPending = null;
      clearTimeout(seatRequestTimer);
      if (selfRole === ROLES.VISITOR) {
        chooserError = code === ERRORS.SEAT_UNAVAILABLE ? 'Seat unavailable.' : message;
      }
      ctx.ui.toast(chooserError || message, { tone: 'error' });
      if (tableSnapshot) {
        syncChooser();
        ctx.wire.sendTable({ type: TABLE_IN.RESYNC });
      }
      return;
    }
    if (code === ERRORS.NOT_HOST) {
      initInFlight = false;
      pendingInitState = null;
    }
    ctx.ui.toast(message, { tone: 'error' });
  }

  function handleMessage(msg) {
    if (!active || !msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case TABLE_OUT.TABLE_STATE:
        handleTableState(msg);
        break;
      case TABLE_OUT.MOVE_REQUEST:
        handleMoveRequest(msg);
        break;
      case TABLE_OUT.DRAFT:
        handleDraft(msg);
        break;
      case TABLE_OUT.NOTICE:
        ctx.ui.toast(msg.message || '', { tone: msg.level === 'error' ? 'error' : 'info' });
        break;
      case TABLE_OUT.CLOSED:
        showClosed(msg.reason === CLOSE_REASONS.HOST_LEFT ? CLOSE_REASONS.HOST_LEFT : CLOSE_REASONS.TABLE_CLOSED);
        break;
      case TABLE_OUT.ERROR:
        handleServerError(msg);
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

  /* ------------------------------- Lifecycle ----------------------------- */

  function connectTable() {
    const { sessionId, nickname, avatarRecipe, playerId } = ctx.getIdentity();
    ctx.wire.connectTable({
      game: gameId,
      tableId,
      mode: requestedMode,
      session: sessionId,
      name: nickname,
      avatar: serializeAvatarForWire(avatarRecipe),
      playerId,
      handlers: {
        onOpen() {
          if (!active) return;
          if (reconnecting) {
            reconnecting = false;
          }
        },
        onClose: handleSocketClose,
        onMessage: handleMessage
      }
    });
  }

  function beginSoloRound(round, { resetFlag = false } = {}) {
    if (!engine) return;
    const identity = ctx.getIdentity() || {};
    const sessionId = identity.sessionId || 'solo';
    const nickname = identity.nickname || 'You';
    you = { sessionId, nickname, role: ROLES.HOST };
    selfRole = ROLES.HOST;
    let fresh;
    try {
      fresh = engine.createState(round, { mode: 'solo' });
    } catch {
      fresh = null;
    }
    if (!fresh || typeof fresh !== 'object' || fresh.board == null) return;
    tableSnapshot = {
      game: GEM_MINER,
      tableId: null,
      number: null,
      status: fresh.status === 'finished' ? TABLE_STATUS.FINISHED : TABLE_STATUS.PLAYING,
      seats: [{ sessionId, nickname, isAI: false }, null],
      hostSessionId: sessionId,
      hostName: nickname,
      occupied: 1,
      reserved: 0,
      spectatorCount: 0,
      spectators: [],
      rematchVotes: [],
      gameState: fresh
    };
    selectedFrom = null;
    movePending = false;
    rematchPending = false;
    if (resetFlag) flagMode = false;
  }

  function ensureResizeObserver() {
    if (!resizeObserver && typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        if (active) scheduleFit();
      });
      resizeObserver.observe(boardArea);
    }
  }

  function activate(route) {
    active = true;
    gameId = route.game;
    tableId = route.tableId;
    requestedMode = route.mode || 'visitor';
    soloMode = gameId === GEM_MINER && route.mode === 'solo';
    soloRound = 1;
    flagMode = false;
    closed = false;
    fatal = false;
    leaving = false;
    leavingSent = false;
    tableSnapshot = null;
    you = null;
    selfRole = null;
    selectedFrom = null;
    remoteDraft = null;
    localDraftKey = '';
    draftStateKey = '';
    solitaireSelected = null;
    movePending = false;
    initInFlight = false;
    pendingInitState = null;
    nextRound = 1;
    chooserError = '';
    chooserModal = null;
    shareModal = null;
    participantsDrawer = null;
    resultsModal = null;
    resultsOpenKey = '';
    resultsDismissedKey = '';
    promotionModal = null;
    connectionStatus = null;
    reconnecting = false;
    soundBaselineSet = false;
    soundMoveKey = '';
    soundFinishedKey = '';
    soundWasFinished = false;
    joinNoticeShown = false;
    autoWatchSent = false;
    seatRequestPending = null;
    clearAiTimer();
    clearTimeout(seatRequestTimer);
    clearTimeout(movePendingTimer);
    clearTimeout(rematchTimer);
    tableLayout.classList.toggle('is-solo', soloMode);

    if (
      !isGameId(gameId) ||
      (!soloMode && (!tableId || tableId.length > 128)) ||
      (requestedMode === 'solo' && !soloMode)
    ) {
      active = false;
      ctx.shell.setContextTitle('Table');
      ctx.shell.clearActions();
      ctx.ui.showStatus({
        id: 'table-fatal',
        title: 'Table not found',
        message: 'This table link is invalid.',
        actions: [
          {
            label: 'Back to lobby',
            variant: 'primary',
            onClick: () =>
              ctx.navigate({ view: 'lobby', game: isGameId(gameId) ? gameId : null }, { skipGuard: true })
          },
          { label: 'Games', onClick: () => ctx.navigate({ view: 'home' }, { skipGuard: true }) }
        ]
      });
      return;
    }

    try {
      engine = getEngine(gameId);
    } catch {
      engine = null;
    }
    if (!engine) {
      active = false;
      ctx.shell.clearActions();
      ctx.ui.showStatus({
        id: 'table-fatal',
        title: 'Game unavailable',
        message: 'Could not load this game.',
        actions: [
          { label: 'Games', variant: 'primary', onClick: () => ctx.navigate({ view: 'home' }, { skipGuard: true }) }
        ]
      });
      return;
    }

    if (soloMode) {
      beginSoloRound(1, { resetFlag: true });
      ctx.shell.setContextTitle('Gem Miner · Solo');
      document.title = 'Gem Miner · Solo — Lodalite';
      render();
      ensureResizeObserver();
      scheduleFit();
      return;
    }

    document.title = `${GAMES[gameId].name} — Lodalite`;
    ctx.shell.setContextTitle(GAMES[gameId].name);
    render();
    connectTable();
    ensureResizeObserver();
    scheduleFit();
  }

  async function confirmLeave() {
    if (soloMode) {
      leaving = true;
      leavingSent = true;
      return true;
    }
    if (closed || fatal) return true;
    if (leaving) return false;
    const seat = mySeat();
    const message =
      seat === 0
        ? 'Leaving closes the table for everyone.'
        : seat === 1
          ? 'Your seat will be released.'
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
    ctx.wire.sendTable({ type: TABLE_IN.LEAVE });
    return true;
  }

  function deactivate() {
    const wasSolo = soloMode;
    active = false;
    clearAiTimer();
    clearTimeout(seatRequestTimer);
    clearTimeout(movePendingTimer);
    clearTimeout(rematchTimer);
    clearConnectionStatus();
    closeViewModals();
    ctx.shell.clearActions();
    if (!wasSolo) {
      const entry = ctx.wire.table;
      if (!closed && !fatal && !leavingSent && entry) {
        leavingSent = true;
        ctx.wire.sendTable({ type: TABLE_IN.LEAVE });
      }
      const shouldDelay = leavingSent && !closed && !fatal;
      if (shouldDelay) {
        window.setTimeout(() => {
          if (ctx.wire.table === entry) ctx.wire.disconnectTable();
        }, 140);
      } else if (entry) {
        ctx.wire.disconnectTable();
      }
    }
    soloMode = false;
    flagMode = false;
    promotionModal = null;
    soundBaselineSet = false;
    soundMoveKey = '';
    soundFinishedKey = '';
    soundWasFinished = false;
    tableLayout.classList.remove('is-solo');
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (fitFrame) {
      cancelAnimationFrame(fitFrame);
      fitFrame = 0;
    }
  }

  function refreshIdentity() {
    if (!active || closed || fatal) return;
    // Refresh self portraits immediately; peers pick up the new recipe on the next connection.
    render();
  }

  return {
    root,
    activate,
    deactivate,
    confirmLeave,
    refreshIdentity,
    onConnectionChange() {
      if (!active) return;
      if (closed || fatal) return;
    }
  };
}
