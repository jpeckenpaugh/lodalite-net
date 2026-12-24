// Lobby view: players sidebar/drawer, live tables, invitations, Create Table.
import {
  GAMES,
  PLAYER_STATUS,
  TABLE_STATUS,
  LOBBY_IN,
  ERRORS,
  isGameId
} from '../../shared/protocol.js';
import { miniBoardSvg } from '../art.js';
import { icon } from '../icons.js';
import {
  getOpponents,
  getQuickOpponent,
  getOpponentById,
  AI_DIFFICULTY_LABELS,
  isAiSeat
} from '../../shared/opponents.js';
import { esc, escAttr, plural, formatCountdown } from '../util.js';

const PLAYER_STATUS_LABELS = {
  [PLAYER_STATUS.AVAILABLE]: 'Available',
  [PLAYER_STATUS.PLAYING]: 'Playing',
  [PLAYER_STATUS.WATCHING]: 'Watching'
};

const TABLE_STATUS_LABELS = {
  [TABLE_STATUS.WAITING]: 'Waiting',
  [TABLE_STATUS.PLAYING]: 'Playing',
  [TABLE_STATUS.FINISHED]: 'Finished'
};

const ERROR_TEXTS = {
  [ERRORS.PLAYER_UNAVAILABLE]: 'Player is no longer available.',
  [ERRORS.INVITE_PENDING]: 'An invitation is already pending.',
  [ERRORS.CANNOT_INVITE_SELF]: 'You cannot invite yourself.',
  [ERRORS.NO_INVITE]: 'That invitation is no longer available.',
  [ERRORS.TABLE_CLOSED]: 'That table has closed.',
  [ERRORS.TABLE_NOT_FOUND]: 'That table no longer exists.',
  [ERRORS.INVALID_OPPONENT]: 'That AI opponent is unavailable.'
};

export function createLobbyView({ root, ctx }) {
  root.innerHTML = `
    <div class="lobby-layout" id="lobby-layout">
      <aside class="lobby-sidebar" id="lobby-sidebar" aria-label="Players">
        <header class="lobby-sidebar-head">
          <h2 class="panel-heading">Players</h2>
          <span class="count-badge" id="lobby-player-count">0</span>
          <button type="button" class="icon-btn sidebar-collapse-btn" id="sidebar-collapse-btn" aria-label="Collapse players sidebar" title="Collapse players">
            ${icon('chevronLeft')}
          </button>
        </header>
        <div class="lobby-sidebar-scroll">
          <ul class="player-list" id="lobby-sidebar-players" aria-label="Players"></ul>
          <section class="ai-section" aria-label="AI opponents">
            <header class="ai-section-head">
              <h3 class="ai-heading">AI opponents</h3>
              <span class="count-badge" id="lobby-ai-count">0</span>
            </header>
            <ul class="ai-list" id="lobby-ai-list"></ul>
          </section>
        </div>
      </aside>
      <section class="lobby-main" aria-label="Tables">
        <section class="lobby-quickbar" id="lobby-quickbar" aria-label="Quick play"></section>
        <div class="tables-scroll" id="lobby-tables-scroll"></div>
      </section>
      <div class="lobby-invalid" id="lobby-invalid" hidden>
        <h2 class="invalid-title">Lobby not found</h2>
        <a class="btn btn-primary" href="/" data-route-home>Back to games</a>
      </div>
    </div>`;

  const layoutEl = root.querySelector('#lobby-layout');
  const sidebarEl = root.querySelector('#lobby-sidebar');
  const sidebarListEl = root.querySelector('#lobby-sidebar-players');
  const sidebarAiListEl = root.querySelector('#lobby-ai-list');
  const sidebarAiCountEl = root.querySelector('#lobby-ai-count');
  const quickBarEl = root.querySelector('#lobby-quickbar');
  const playerCountEl = root.querySelector('#lobby-player-count');
  const collapseBtn = root.querySelector('#sidebar-collapse-btn');
  const tablesEl = root.querySelector('#lobby-tables-scroll');
  const invalidEl = root.querySelector('#lobby-invalid');

  let active = false;
  let gameId = null;
  let connected = false;
  let loaded = false;
  let state = { you: null, players: [], tables: [], invite: null };
  let sidebarCollapsed = false;
  let playersDrawer = null;
  let pendingCreate = false;
  let pendingAiStart = null;
  let aiStartTimer = null;
  let pendingInviteTarget = null;
  let pendingInviteAction = null;
  let createTimer = null;
  let inviteActionTimer = null;
  let inviteNotification = null;
  let inviteTimer = null;
  let dismissedInviteKey = '';
  let lastInviteKey = '';

  const isNarrow = () => window.matchMedia('(max-width: 720px)').matches;

  function getIdentity() {
    return ctx.getIdentity();
  }

  function myInfo() {
    return state.you || getIdentity();
  }

  /* ------------------------------- Players ------------------------------- */

  function playerRowHtml(player) {
    const me = myInfo();
    const isSelf = player.sessionId === me.sessionId;
    const status = player.status || PLAYER_STATUS.AVAILABLE;
    const statusLabel = PLAYER_STATUS_LABELS[status] || 'Available';
    const initial = (player.nickname || '?').trim().charAt(0).toUpperCase() || '?';
    const interactive = !isSelf;
    const affordance = isSelf
      ? ''
      : status === PLAYER_STATUS.AVAILABLE
        ? icon('invite')
        : icon('eye');
    return `
      <li class="player-row" data-session-id="${escAttr(player.sessionId)}" data-status="${escAttr(status)}" data-self="${isSelf ? '1' : '0'}"
          ${interactive ? 'tabindex="0" role="button" aria-haspopup="menu"' : ''}
          aria-label="${escAttr(`${player.nickname}, ${statusLabel}`)}">
        <span class="avatar" aria-hidden="true">${esc(initial)}</span>
        <span class="player-info">
          <span class="player-name">${esc(player.nickname)}${isSelf ? ' <span class="you-tag">You</span>' : ''}</span>
          <span class="badge badge-${escAttr(status)}">${esc(statusLabel)}</span>
        </span>
        <span class="player-affordance" aria-hidden="true">${affordance}</span>
      </li>`;
  }

  function renderPlayerLists() {
    const html = state.players.length
      ? state.players.map(playerRowHtml).join('')
      : '<li class="empty-inline">No players</li>';
    if (sidebarListEl) sidebarListEl.innerHTML = html;
    if (playersDrawer?.isOpen()) {
      const drawerList = playersDrawer.body.querySelector('#lobby-drawer-players');
      if (drawerList) drawerList.innerHTML = html;
    }
    if (playerCountEl) playerCountEl.textContent = String(state.players.length);
  }

  function aiRowHtml(opponent) {
    const label = AI_DIFFICULTY_LABELS[opponent.difficulty] || opponent.difficulty || 'AI';
    const pending = pendingAiStart === opponent.id;
    const disabled = !connected || pendingAiStart !== null;
    const actionLabel = pending
      ? `Starting match against ${opponent.name}`
      : `Play against ${opponent.name}, AI ${label}`;
    return `
      <li class="ai-row${pending ? ' is-pending' : ''}" data-opponent-id="${escAttr(opponent.id)}" data-difficulty="${escAttr(opponent.difficulty)}">
        <span class="ai-avatar" style="--ai-accent:${escAttr(opponent.accent || '#5eead4')}" aria-hidden="true">${esc(opponent.avatar || '🤖')}</span>
        <span class="ai-info">
          <span class="ai-name">${esc(opponent.name)}</span>
          <span class="ai-tag">AI · ${esc(label)}</span>
        </span>
        <button type="button" class="btn btn-small btn-secondary ai-play-btn" data-action="play-ai" data-opponent-id="${escAttr(opponent.id)}" aria-label="${escAttr(actionLabel)}" ${disabled ? 'disabled' : ''}>${pending ? 'Starting…' : 'Play'}</button>
      </li>`;
  }

  function renderAiLists() {
    const opponents = gameId && isGameId(gameId) ? getOpponents(gameId) : [];
    const html = opponents.length
      ? opponents.map(aiRowHtml).join('')
      : '<li class="empty-inline">No opponents</li>';
    const sideSection = root.querySelector('.lobby-sidebar .ai-section');
    if (sideSection) sideSection.hidden = opponents.length === 0;
    if (sidebarAiListEl) sidebarAiListEl.innerHTML = html;
    if (sidebarAiCountEl) sidebarAiCountEl.textContent = String(opponents.length);
    if (playersDrawer?.isOpen()) {
      const drawerList = playersDrawer.body.querySelector('#lobby-drawer-ai-list');
      if (drawerList) drawerList.innerHTML = html;
      const drawerCount = playersDrawer.body.querySelector('#lobby-drawer-ai-count');
      if (drawerCount) drawerCount.textContent = String(opponents.length);
    }
  }

  function renderQuickBar() {
    if (!quickBarEl) return;
    if (!gameId || !isGameId(gameId)) {
      quickBarEl.innerHTML = '';
      return;
    }
    if (GAMES[gameId]?.singlePlayer) {
      const disabled = !connected || pendingAiStart !== null;
      const pending = pendingAiStart === 'solitaire';
      quickBarEl.classList.remove('is-solo');
      quickBarEl.classList.add('is-solitaire');
      quickBarEl.innerHTML = `
        <div class="solitaire-setup">
          <label class="sol-rule"><span>Draw</span>
            <select id="sol-draw" class="sol-select" aria-label="Cards to draw">
              <option value="1">1 card</option>
              <option value="3">3 cards</option>
            </select>
          </label>
          <label class="sol-rule"><span>Redeals</span>
            <select id="sol-redeals" class="sol-select" aria-label="Redeals">
              <option value="-1">Unlimited</option>
              <option value="3">3</option>
              <option value="1">1</option>
            </select>
          </label>
          <button type="button" class="quick-play-btn solitaire-start" data-action="start-solitaire" ${disabled ? 'disabled' : ''} aria-label="Start Solitaire">
            <span class="quick-play-text"><span class="quick-play-title">${pending ? 'Dealing…' : 'Deal'}</span><span class="quick-play-sub">Klondike solitaire</span></span>
          </button>
        </div>`;
      return;
    }
    const quick = getQuickOpponent(gameId);
    const solo = gameId === 'gem-miner';
    const busy = pendingAiStart !== null;
    const disabled = !connected || busy;
    const quickPending = busy && quick && pendingAiStart === quick.id;
    const accent = quick?.accent || '#5eead4';
    const quickHtml = quick
      ? `<button type="button" class="quick-play-btn${quickPending ? ' is-pending' : ''}" data-action="quick-play" data-opponent-id="${escAttr(quick.id)}" ${disabled ? 'disabled' : ''} aria-label="${escAttr(`Quick Play against ${quick.name}, ${quickPending ? 'starting' : 'Regular AI'}`)}">
          <span class="ai-avatar" style="--ai-accent:${escAttr(accent)}" aria-hidden="true">${esc(quick.avatar || '🤖')}</span>
          <span class="quick-play-text">
            <span class="quick-play-title">${quickPending ? 'Starting…' : 'Quick Play'}</span>
            <span class="quick-play-sub">${esc(quick.name)} · Regular</span>
          </span>
        </button>`
      : '';
    const soloHtml = solo
      ? `<button type="button" class="solo-btn" data-action="solo" ${disabled ? 'disabled' : ''} aria-label="Play Gem Miner solo">
          <span class="solo-icon" aria-hidden="true">${icon('gem')}</span>
          <span>Solo</span>
        </button>`
      : '';
    quickBarEl.innerHTML = quickHtml + soloHtml;
    quickBarEl.classList.toggle('is-solo', solo);
    quickBarEl.classList.remove('is-solitaire');
  }

  function openPlayersDrawer() {
    if (playersDrawer?.isOpen()) return;
    playersDrawer = ctx.ui.openDrawer({
      side: 'left',
      title: `Players`,
      body: `<ul class="player-list" id="lobby-drawer-players" aria-label="Players"></ul>
        <section class="ai-section drawer-ai-section" aria-label="AI opponents">
          <header class="ai-section-head">
            <h3 class="ai-heading">AI opponents</h3>
            <span class="count-badge" id="lobby-drawer-ai-count">0</span>
          </header>
          <ul class="ai-list" id="lobby-drawer-ai-list"></ul>
        </section>`,
      className: 'players-drawer',
      onClose: () => {
        playersDrawer = null;
      }
    });
    bindPlayerList(playersDrawer.body);
    bindAiList(playersDrawer.body);
    renderPlayerLists();
    renderAiLists();
    const drawerSection = playersDrawer.body.querySelector('.drawer-ai-section');
    if (drawerSection) drawerSection.hidden = (getOpponents(gameId).length === 0);
  }

  function togglePlayers() {
    if (isNarrow()) {
      if (playersDrawer?.isOpen()) playersDrawer.close();
      else openPlayersDrawer();
    } else {
      sidebarCollapsed = !sidebarCollapsed;
      layoutEl.classList.toggle('is-sidebar-collapsed', sidebarCollapsed);
      updateActionBar();
    }
  }

  function findPlayer(sessionId) {
    return state.players.find((p) => p.sessionId === sessionId) || null;
  }

  function openPlayerMenu(row) {
    if (!row || row.dataset.self === '1') return;
    const player = findPlayer(row.dataset.sessionId);
    if (!player) return;
    const status = player.status;
    const items = [];
    if (status === PLAYER_STATUS.AVAILABLE) {
      const busy = pendingInviteTarget !== null || !connected;
      items.push({
        label: pendingInviteTarget === player.sessionId ? 'Inviting…' : 'Invite',
        icon: 'invite',
        disabled: busy,
        onSelect: () => sendInvite(player.sessionId)
      });
    } else if (player.tableId) {
      items.push({
        label: status === PLAYER_STATUS.WATCHING ? 'Resume watching' : 'Observe',
        icon: 'eye',
        onSelect: () => ctx.navigate({ view: 'table', game: gameId, tableId: player.tableId, mode: 'watch' })
      });
    }
    if (!items.length) return;
    ctx.ui.openContextMenu({ anchor: row, items, ariaLabel: `${player.nickname} actions` });
  }

  function bindPlayerList(container) {
    if (!container) return;
    container.addEventListener('click', (event) => {
      const row = event.target.closest('.player-row');
      if (!row || row.dataset.self === '1') return;
      openPlayerMenu(row);
    });
    container.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('.player-row');
      if (!row || row.dataset.self === '1') return;
      event.preventDefault();
      openPlayerMenu(row);
    });
  }

  function bindAiList(container) {
    if (!container) return;
    container.addEventListener('click', (event) => {
      if (event.target.closest('button:disabled')) return;
      const playBtn = event.target.closest('[data-action="play-ai"]');
      const row = event.target.closest('.ai-row');
      const holder = playBtn || row;
      if (!holder) return;
      event.preventDefault();
      const opponentId = playBtn?.dataset.opponentId || row?.dataset.opponentId;
      if (opponentId) startAiMatch(opponentId);
    });
  }

  /* ------------------------------- Tables -------------------------------- */

  function tableCardHtml(table) {
    const me = myInfo();
    const statusLabel = TABLE_STATUS_LABELS[table.status] || 'Waiting';
    const number = table.number ?? table.tableId;
    const seats = Array.isArray(table.seats) ? table.seats : [null, null];
    const singlePlayer = table.singlePlayer === true;
    const seatList = singlePlayer ? seats.slice(0, 1) : seats;
    const seatHtml = (seat, index) => {
      if (!seat) {
        return `<li class="table-seat is-open"><span class="seat-dot"></span><span>Open seat</span></li>`;
      }
      if (isAiSeat(seat)) {
        const opponent =
          getOpponentById(seat.opponentId) ||
          getOpponents(gameId).find((o) => o.difficulty === seat.difficulty) ||
          null;
        const name = seat.nickname || opponent?.name || 'AI opponent';
        const avatar = seat.avatar || opponent?.avatar || '🤖';
        const accent = seat.accent || opponent?.accent || '#5eead4';
        const difficulty = seat.difficulty || opponent?.difficulty || 'regular';
        const label = AI_DIFFICULTY_LABELS[difficulty] || difficulty;
        return `<li class="table-seat is-ai" data-ai-seat="1" data-difficulty="${escAttr(difficulty)}">
          <span class="ai-avatar ai-avatar-xs" style="--ai-accent:${escAttr(accent)}" aria-hidden="true">${esc(avatar)}</span>
          <span class="table-seat-name">${esc(name)}</span>
          <span class="mini-tag ai-tag">AI · ${esc(label)}</span>
        </li>`;
      }
      const tags = [];
      if (seat.sessionId === table.hostSessionId) tags.push('<span class="mini-tag">Host</span>');
      if (seat.sessionId === me.sessionId && !seat.reserved) tags.push('<span class="mini-tag mini-tag-you">You</span>');
      if (seat.reserved) tags.push('<span class="mini-tag mini-tag-reserved">Invited</span>');
      return `<li class="table-seat${seat.reserved ? ' is-reserved' : ''}"><span class="seat-dot seat-${index}"></span><span class="table-seat-name">${esc(seat.nickname || 'Player')}</span>${tags.join('')}</li>`;
    };

    let actionHtml;
    const openCount = Number.isFinite(table.open) ? table.open : 0;
    const meSeated = seats.some((seat) => seat && !seat.reserved && seat.sessionId === me.sessionId);
    if (meSeated) {
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="open" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId })}">Open table</a>`;
    } else if (table.status === TABLE_STATUS.WAITING && openCount > 0) {
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="join" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId, mode: 'join' })}">Join table</a>`;
    } else {
      const label = table.status === TABLE_STATUS.PLAYING ? 'Observe' : table.status === TABLE_STATUS.FINISHED ? 'View board' : 'Watch';
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="watch" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId, mode: 'watch' })}">${label}</a>`;
    }

    return `
      <article class="table-card" data-table-id="${escAttr(table.tableId)}" data-status="${escAttr(table.status)}">
        <header class="table-card-head">
          <div class="table-card-title-wrap">
            <h3 class="table-card-title">Table ${esc(String(number))}</h3>
            <span class="badge badge-${escAttr(table.status)}">${esc(statusLabel)}</span>
          </div>
          <span class="table-card-preview" aria-hidden="true">${miniBoardSvg(gameId)}</span>
        </header>
        <ul class="table-card-seats">${seatHtml(seats[0], 0)}${seatHtml(seats[1], 1)}</ul>
        <footer class="table-card-foot">
          <span class="table-card-meta">${openCount} open<span class="dot-sep">·</span>${table.spectatorCount || 0} watching</span>
          ${actionHtml}
        </footer>
      </article>`;
  }

  function renderTables() {
    if (!loaded) {
      tablesEl.innerHTML = Array.from({ length: 2 }, () => '<div class="table-card skeleton-card" aria-hidden="true"></div>').join('');
      return;
    }
    if (!state.tables.length) {
      tablesEl.innerHTML = `<div class="empty-state"><strong>No tables</strong></div>`;
      return;
    }
    tablesEl.innerHTML = state.tables.map(tableCardHtml).join('');
  }

  /* ------------------------------- Invites ------------------------------- */

  function inviteKey(invite) {
    if (!invite) return '';
    return [invite.id, invite.tableId, invite.fromSessionId, invite.expiresAt].join('|');
  }

  function inviteActionHandlers(handle) {
    return [
      {
        label: pendingInviteAction === 'accept' ? 'Accepting…' : 'Accept',
        variant: 'primary',
        disabled: pendingInviteAction !== null || !connected,
        onClick: () => handleInviteAction('accept', handle)
      },
      {
        label: pendingInviteAction === 'decline' ? 'Declining…' : 'Decline',
        variant: 'secondary',
        disabled: pendingInviteAction !== null || !connected,
        onClick: () => handleInviteAction('decline', handle)
      }
    ];
  }

  function inviteMessage(invite) {
    const gameName = GAMES[invite.game]?.name || GAMES[gameId]?.name || 'game';
    const number = invite.tableNumber ?? invite.number ?? '?';
    const remaining = Number(invite.expiresAt) - Date.now();
    const tail = remaining > 0 ? ` · ${formatCountdown(remaining)}` : ' · expired';
    return `${invite.fromName || 'A player'} · ${gameName} · Table ${number}${tail}`;
  }

  function syncInviteNotification() {
    const invite = state.invite;
    const key = inviteKey(invite);
    if (key !== lastInviteKey) {
      lastInviteKey = key;
      dismissedInviteKey = '';
    }
    if (!invite) {
      stopInviteTimer();
      if (inviteNotification) {
        inviteNotification.close({ silent: true });
        inviteNotification = null;
      }
      return;
    }
    if (dismissedInviteKey === key) {
      if (inviteNotification) {
        inviteNotification.close({ silent: true });
        inviteNotification = null;
      }
      return;
    }
    const host = invite.fromName || 'A player';
    const title = `${host} invited you`;
    const message = inviteMessage(invite);
    const actions = [
      {
        label: pendingInviteAction === 'accept' ? 'Accepting…' : 'Accept',
        variant: 'primary',
        disabled: pendingInviteAction !== null || !connected,
        onClick: () => handleInviteAction('accept', inviteNotification)
      },
      {
        label: pendingInviteAction === 'decline' ? 'Declining…' : 'Decline',
        variant: 'secondary',
        disabled: pendingInviteAction !== null || !connected,
        onClick: () => handleInviteAction('decline', inviteNotification)
      }
    ];
    if (inviteNotification && !inviteNotification.closed) {
      inviteNotification.update({ title, message, actions });
    } else {
      inviteNotification = ctx.ui.notify({
        id: 'lobby-invite',
        tone: 'urgent',
        title,
        message,
        actions,
        dismissible: true,
        onDismiss: () => {
          dismissedInviteKey = key;
        }
      });
    }
    startInviteTimer();
  }

  function stopInviteTimer() {
    if (inviteTimer) {
      window.clearInterval(inviteTimer);
      inviteTimer = null;
    }
  }

  function startInviteTimer() {
    if (inviteTimer) return;
    inviteTimer = window.setInterval(() => {
      if (!active || !state.invite) {
        stopInviteTimer();
        return;
      }
      if (inviteNotification && !inviteNotification.closed) {
        inviteNotification.update({ message: inviteMessage(state.invite) });
      }
    }, 500);
  }

  function handleInviteAction(action, handle) {
    if (!state.invite || pendingInviteAction !== null || !connected) return;
    pendingInviteAction = action;
    const sent = ctx.wire.sendLobby({
      type: action === 'accept' ? LOBBY_IN.ACCEPT_INVITE : LOBBY_IN.DECLINE_INVITE
    });
    if (!sent) {
      pendingInviteAction = null;
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    if (handle && !handle.closed) {
      handle.update({
        message: inviteMessage(state.invite),
        actions: inviteActionHandlers(handle)
      });
    }
    inviteActionTimer = window.setTimeout(() => {
      pendingInviteAction = null;
      inviteActionTimer = null;
      syncInviteNotification();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 7000);
  }

  /* ------------------------------ Requests ------------------------------- */

  function updateActionBar() {
    if (!active) return;
    const playerCount = state.players.length;
    ctx.shell.setActions({
      left: [
        {
          id: 'players',
          label: 'Players',
          icon: 'users',
          badge: loaded ? String(playerCount) : null,
          title: isNarrow() ? 'Show players' : sidebarCollapsed ? 'Show players sidebar' : 'Hide players sidebar',
          onClick: togglePlayers
        }
      ],
      center: GAMES[gameId]?.singlePlayer
        ? []
        : [
            {
              id: 'create-table',
              label: pendingCreate ? 'Creating…' : 'Create Table',
              icon: 'plus',
              variant: 'primary',
              disabled: !connected || pendingCreate,
              onClick: createTable
            }
          ],
      right: []
    });
  }

  /* ------------------------------ AI matches ----------------------------- */

  function clearPendingAiStart() {
    pendingAiStart = null;
    if (aiStartTimer) {
      window.clearTimeout(aiStartTimer);
      aiStartTimer = null;
    }
  }

  function startAiMatch(opponentId) {
    if (!connected || pendingAiStart !== null || !gameId || !isGameId(gameId)) return;
    const opponent = getOpponents(gameId).find((o) => o.id === opponentId);
    if (!opponent) return;
    pendingAiStart = opponent.id;
    renderAiLists();
    renderQuickBar();
    if (!ctx.wire.sendLobby({ type: LOBBY_IN.START_AI_MATCH, game: gameId, opponentId: opponent.id })) {
      clearPendingAiStart();
      renderAiLists();
      renderQuickBar();
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    aiStartTimer = window.setTimeout(() => {
      clearPendingAiStart();
      renderAiLists();
      renderQuickBar();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 8000);
  }

  function startSolitaire(options) {
    if (!connected || pendingAiStart !== null || !gameId || !isGameId(gameId)) return;
    pendingAiStart = 'solitaire';
    renderQuickBar();
    if (
      !ctx.wire.sendLobby({
        type: LOBBY_IN.START_SOLO_TABLE,
        game: gameId,
        options
      })
    ) {
      clearPendingAiStart();
      renderQuickBar();
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    aiStartTimer = window.setTimeout(() => {
      clearPendingAiStart();
      renderQuickBar();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 8000);
  }

  function createTable() {
    if (pendingCreate || !connected) return;
    pendingCreate = true;
    updateActionBar();
    if (!ctx.wire.sendLobby({ type: LOBBY_IN.CREATE_TABLE })) {
      pendingCreate = false;
      updateActionBar();
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    createTimer = window.setTimeout(() => {
      pendingCreate = false;
      createTimer = null;
      updateActionBar();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 8000);
  }

  function sendInvite(targetSessionId) {
    if (pendingInviteTarget !== null || !connected) return;
    pendingInviteTarget = targetSessionId;
    renderPlayerLists();
    if (!ctx.wire.sendLobby({ type: LOBBY_IN.INVITE, targetSessionId })) {
      pendingInviteTarget = null;
      renderPlayerLists();
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    createTimer = window.setTimeout(() => {
      pendingInviteTarget = null;
      renderPlayerLists();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 8000);
  }

  /* ------------------------------ Messages ------------------------------- */

  function handleMessage(msg) {
    if (!active || !msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'lobbyState': {
        loaded = true;
        state = {
          you: msg.you || null,
          players: Array.isArray(msg.players) ? msg.players : [],
          tables: Array.isArray(msg.tables) ? msg.tables : [],
          invite: msg.invite || null
        };
        pendingCreate = false;
        pendingInviteTarget = null;
        clearPendingAiStart();
        renderAll();
        syncInviteNotification();
        break;
      }
      case 'summary': {
        updateActionBar();
        break;
      }
      case 'invite': {
        state.invite = msg.invite || null;
        if (!msg.invite) pendingInviteAction = null;
        syncInviteNotification();
        if (playersDrawer?.isOpen()) renderPlayerLists();
        break;
      }
      case 'created':
      case 'invited': {
        pendingCreate = false;
        pendingInviteTarget = null;
        clearPendingAiStart();
        if (msg.game && msg.tableId) {
          ctx.navigate({ view: 'table', game: msg.game, tableId: msg.tableId });
        } else {
          renderAll();
        }
        break;
      }
      case 'inviteAccepted': {
        pendingInviteAction = null;
        clearTimeout(inviteActionTimer);
        closeInviteNotification();
        if (msg.game && msg.tableId) {
          ctx.navigate({ view: 'table', game: msg.game, tableId: msg.tableId });
        }
        break;
      }
      case 'inviteDeclined': {
        pendingInviteAction = null;
        clearTimeout(inviteActionTimer);
        state.invite = null;
        closeInviteNotification();
        renderAll();
        break;
      }
      case 'error': {
        pendingCreate = false;
        pendingInviteTarget = null;
        pendingInviteAction = null;
        clearPendingAiStart();
        clearTimeout(inviteActionTimer);
        updateActionBar();
        renderAll();
        syncInviteNotification();
        const text = ERROR_TEXTS[msg.code] || msg.message || 'Request failed.';
        ctx.ui.toast(text, { tone: 'error' });
        ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
        break;
      }
      default:
        break;
    }
  }

  function closeInviteNotification() {
    stopInviteTimer();
    if (inviteNotification) {
      inviteNotification.close({ silent: true });
      inviteNotification = null;
    }
  }

  function renderAll() {
    layoutEl.classList.toggle('is-sidebar-collapsed', sidebarCollapsed);
    renderPlayerLists();
    renderAiLists();
    renderQuickBar();
    renderTables();
    updateActionBar();
  }

  /* --------------------------- Lifecycle / wiring ------------------------ */

  function activate(route) {
    active = true;
    gameId = route.game;
    connected = false;
    loaded = false;
    pendingCreate = false;
    pendingInviteTarget = null;
    pendingInviteAction = null;
    clearPendingAiStart();
    state = { you: null, players: [], tables: [], invite: null };
    dismissedInviteKey = '';
    lastInviteKey = '';

    if (!isGameId(gameId)) {
      invalidEl.hidden = false;
      layoutEl.classList.add('is-invalid');
      quickBarEl.innerHTML = '';
      ctx.shell.setContextTitle('Lobby');
      ctx.shell.clearActions();
      return;
    }
    invalidEl.hidden = true;
    layoutEl.classList.remove('is-invalid');
    document.title = `${GAMES[gameId].name} — Lodalite`;
    ctx.shell.setContextTitle(GAMES[gameId].name);
    renderAll();

    const { sessionId, nickname } = getIdentity();
    ctx.wire.connectLobby({
      game: gameId,
      session: sessionId,
      name: nickname,
      handlers: {
        onOpen() {
          if (!active) return;
          connected = true;
          renderAiLists();
          renderQuickBar();
          updateActionBar();
          if (!loaded) {
            // Server sends lobbyState immediately; just refresh actions.
            renderPlayerLists();
          }
        },
        onClose() {
          if (!active) return;
          connected = false;
          clearPendingAiStart();
          renderAiLists();
          renderQuickBar();
          updateActionBar();
          syncInviteNotification();
        },
        onMessage: handleMessage
      }
    });
  }

  function deactivate() {
    active = false;
    clearTimeout(createTimer);
    clearTimeout(inviteActionTimer);
    clearPendingAiStart();
    createTimer = null;
    inviteActionTimer = null;
    closeInviteNotification();
    if (playersDrawer?.isOpen()) playersDrawer.close({ immediate: true });
    playersDrawer = null;
    ctx.wire.disconnectLobby();
    ctx.shell.clearActions();
  }

  function onConnectionChange() {
    if (!active || !isGameId(gameId)) return;
    connected = !!ctx.wire.lobby && ctx.wire.lobby.status === 'online';
    clearPendingAiStart();
    renderAiLists();
    renderQuickBar();
    updateActionBar();
    syncInviteNotification();
  }

  function refreshIdentity() {
    if (!active || !isGameId(gameId)) return;
    const { sessionId, nickname } = getIdentity();
    // Reconnect with the same session id and new display name.
    ctx.wire.connectLobby({
      game: gameId,
      session: sessionId,
      name: nickname,
      handlers: {
        onOpen() {
          if (!active) return;
          connected = true;
          renderAiLists();
          renderQuickBar();
          updateActionBar();
        },
        onClose() {
          if (!active) return;
          connected = false;
          clearPendingAiStart();
          renderAiLists();
          renderQuickBar();
          updateActionBar();
          syncInviteNotification();
        },
        onMessage: handleMessage
      }
    });
  }

  collapseBtn?.addEventListener('click', () => {
    sidebarCollapsed = true;
    layoutEl.classList.add('is-sidebar-collapsed');
    updateActionBar();
  });

  quickBarEl?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    if (btn.dataset.action === 'quick-play') {
      startAiMatch(btn.dataset.opponentId);
    } else if (btn.dataset.action === 'solo') {
      ctx.navigate({ view: 'table', game: 'gem-miner', mode: 'solo' });
    } else if (btn.dataset.action === 'start-solitaire') {
      const drawEl = quickBarEl.querySelector('#sol-draw');
      const redealsEl = quickBarEl.querySelector('#sol-redeals');
      const options = {
        drawCount: Number(drawEl?.value) === 3 ? 3 : 1,
        redeals: Number(redealsEl?.value)
      };
      startSolitaire(options);
    }
  });

  bindPlayerList(root.querySelector('.lobby-layout'));
  bindAiList(sidebarEl);
  window.addEventListener('resize', () => {
    if (active) updateActionBar();
  });

  return { root, activate, deactivate, onConnectionChange, refreshIdentity };
}
