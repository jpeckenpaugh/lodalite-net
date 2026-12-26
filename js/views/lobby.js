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
import {
  aiPortraitHtml,
  aiPortraitMeta,
  hydratePortraits,
  openRulesFor,
  portraitForPerson,
  serializeAvatarForWire
} from '../avatar-ui.js';
import { getRecord, formatRecord } from '../records.js';
import { SCENARIOS, SCENARIO_LIST } from '../../shared/chinese-checkers.js';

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

const EUCHRE_GAME = 'euchre';
const EUCHRE_POSITIONS = [
  { index: 1, key: 'west', label: 'West' },
  { index: 2, key: 'north', label: 'North' },
  { index: 3, key: 'east', label: 'East' }
];
const EUCHRE_CARD_POSITIONS = ['South', 'West', 'North', 'East'];
const EUCHRE_TARGETS = [5, 7, 10];
const EUCHRE_LONER_POINTS = [2, 4];

function euchreOpponentByDifficulty(difficulty) {
  return getOpponents(EUCHRE_GAME).find((o) => o.difficulty === difficulty) || null;
}

function euchreDefaults() {
  return {
    west: euchreOpponentByDifficulty('easy')?.id || 'euchre-easy',
    north: euchreOpponentByDifficulty('regular')?.id || 'euchre-regular',
    east: euchreOpponentByDifficulty('pro')?.id || 'euchre-pro',
    targetScore: 10,
    stickDealer: true,
    allowAlone: true,
    lonerPoints: 4
  };
}

function euchreOptionsFromValues(values) {
  return {
    targetScore: EUCHRE_TARGETS.includes(Number(values.targetScore)) ? Number(values.targetScore) : 10,
    stickDealer: Boolean(values.stickDealer),
    allowAlone: Boolean(values.allowAlone),
    lonerPoints: Number(values.lonerPoints) === 2 ? 2 : 4
  };
}

function euchreSeatConfigFromValues(values) {
  const seatConfig = [{ kind: 'host' }];
  for (const pos of EUCHRE_POSITIONS) {
    const val = values[pos.key];
    if (!val || val === 'open') seatConfig.push({ kind: 'open' });
    else seatConfig.push({ kind: 'ai', opponentId: val });
  }
  return seatConfig;
}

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
  let pendingEuchreStart = null;
  let euchreTimer = null;
  let euchreModal = null;
  let euchreForm = euchreDefaults();
  let chineseScenario = 'classic';
  let chinesePegs = 10;
  let pendingInviteTarget = null;
  let pendingInviteAction = null;
  let createTimer = null;
  let inviteActionTimer = null;
  let inviteNotification = null;
  let inviteTimer = null;
  let dismissedInviteKey = '';
  let lastInviteKey = '';
  let pendingIntent = null;
  let intentHandled = false;

  const isNarrow = () => window.matchMedia('(max-width: 720px)').matches;

  function getIdentity() {
    return ctx.getIdentity();
  }

  function myInfo() {
    return state.you || getIdentity();
  }

  function avatarQuery() {
    return serializeAvatarForWire(getIdentity().avatarRecipe);
  }

  function portraitForPlayer(player, { size = 34, state: motion = 'idle', className = '' } = {}) {
    return portraitForPerson(player, {
      gameId,
      self: getIdentity(),
      size,
      state: motion,
      className,
      decorative: true
    });
  }

  /* ------------------------------- Players ------------------------------- */

  function playerRowHtml(player) {
    const me = myInfo();
    const isSelf = player.sessionId === me.sessionId;
    const status = player.status || PLAYER_STATUS.AVAILABLE;
    const statusLabel = PLAYER_STATUS_LABELS[status] || 'Available';
    const interactive = !isSelf;
    const affordance = isSelf
      ? ''
      : status === PLAYER_STATUS.AVAILABLE
        ? icon('invite')
        : icon('eye');
    const portrait = portraitForPlayer(player, { size: 34, className: 'avatar' });
    return `
      <li class="player-row" data-session-id="${escAttr(player.sessionId)}" data-status="${escAttr(status)}" data-self="${isSelf ? '1' : '0'}"
          ${interactive ? 'tabindex="0" role="button" aria-haspopup="menu"' : ''}
          aria-label="${escAttr(`${player.nickname}, ${statusLabel}`)}">
        ${portrait}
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
    if (sidebarListEl) {
      sidebarListEl.innerHTML = html;
      hydratePortraits(sidebarListEl);
    }
    if (playersDrawer?.isOpen()) {
      const drawerList = playersDrawer.body.querySelector('#lobby-drawer-players');
      if (drawerList) {
        drawerList.innerHTML = html;
        hydratePortraits(drawerList);
      }
    }
    if (playerCountEl) playerCountEl.textContent = String(state.players.length);
  }

  function aiRowHtml(opponent) {
    const meta = aiPortraitMeta(gameId, opponent);
    const label = meta.label;
    const pending = pendingAiStart === opponent.id;
    const disabled = !connected || pendingAiStart !== null;
    const actionLabel = pending
      ? `Starting match against ${opponent.name}`
      : `Play against ${opponent.name}, AI ${label}`;
    const record = getRecord(gameId, opponent.id);
    const recordText = formatRecord(record);
    const recordTitle = record.played
      ? `Your record vs ${opponent.name}: ${record.wins} wins, ${record.losses} losses${record.draws ? `, ${record.draws} draws` : ''}`
      : `No completed games vs ${opponent.name} yet`;
    const portrait = aiPortraitHtml(gameId, opponent, {
      size: 32,
      className: 'ai-avatar',
      state: pending ? 'joining' : 'idle'
    });
    return `
      <li class="ai-row${pending ? ' is-pending' : ''}" data-opponent-id="${escAttr(opponent.id)}" data-difficulty="${escAttr(opponent.difficulty)}">
        ${portrait}
        <span class="ai-info">
          <span class="ai-name">${esc(opponent.name)}</span>
          <span class="ai-sub">
            <span class="ai-tag">AI · ${esc(label)}</span>
            <span class="ai-record" title="${escAttr(recordTitle)}">${esc(recordText)}</span>
          </span>
          <span class="ai-playstyle">${esc(meta.playStyle)}</span>
        </span>
        <button type="button" class="btn btn-small btn-secondary ai-play-btn" data-action="play-ai" data-opponent-id="${escAttr(opponent.id)}" aria-label="${escAttr(actionLabel)}" ${disabled ? 'disabled' : ''}>${pending ? 'Starting…' : 'Play'}</button>
      </li>`;
  }

  function renderAiLists() {
    const opponents = gameId && isGameId(gameId) ? getOpponents(gameId) : [];
    const hideOpponents = opponents.length === 0 || gameId === EUCHRE_GAME || Boolean(GAMES[gameId]?.singlePlayer);
    const html = opponents.length
      ? opponents.map(aiRowHtml).join('')
      : '<li class="empty-inline">No opponents</li>';
    const sideSection = root.querySelector('.lobby-sidebar .ai-section');
    if (sideSection) sideSection.hidden = hideOpponents;
    if (sidebarAiListEl) {
      sidebarAiListEl.innerHTML = html;
      hydratePortraits(sidebarAiListEl);
    }
    if (sidebarAiCountEl) sidebarAiCountEl.textContent = String(opponents.length);
    if (playersDrawer?.isOpen()) {
      const drawerList = playersDrawer.body.querySelector('#lobby-drawer-ai-list');
      if (drawerList) {
        drawerList.innerHTML = html;
        hydratePortraits(drawerList);
      }
      const drawerCount = playersDrawer.body.querySelector('#lobby-drawer-ai-count');
      if (drawerCount) drawerCount.textContent = String(opponents.length);
      const drawerSection = playersDrawer.body.querySelector('.drawer-ai-section');
      if (drawerSection) drawerSection.hidden = hideOpponents;
    }
  }

  function renderQuickBar() {
    if (!quickBarEl) return;
    if (!gameId || !isGameId(gameId)) {
      quickBarEl.innerHTML = '';
      return;
    }
    if (GAMES[gameId]?.singlePlayer && GAMES[gameId]?.localAi && gameId !== 'solitaire') {
      const opponents = getOpponents(gameId);
      const disabled = !connected || pendingAiStart !== null;
      const pending = pendingAiStart === 'local-ai';
      quickBarEl.classList.remove('is-solo', 'is-solitaire', 'is-euchre', 'is-cc-setup');
      quickBarEl.innerHTML = `
        <div class="solitaire-setup local-ai-setup">
          <button type="button" class="quick-play-btn solitaire-start" data-action="play-local-ai" ${disabled ? 'disabled' : ''} aria-label="Play ${escAttr(GAMES[gameId].name)} against AI">
            <span class="quick-play-text">
              <span class="quick-play-title">${pending ? 'Starting…' : 'Play vs AI'}</span>
              <span class="quick-play-sub">${opponents.map((o) => `${esc(o.avatar)} ${esc(o.name)}`).join(' · ')}</span>
            </span>
          </button>
        </div>`;
      hydratePortraits(quickBarEl);
      return;
    }
    if (gameId === 'chinese-checkers') {
      const scenario = SCENARIOS[chineseScenario] || SCENARIOS.classic;
      if (!scenario.allowedPegs.includes(chinesePegs)) chinesePegs = scenario.defaultPegs;
      const disabled = !connected || pendingAiStart !== null;
      const pending = pendingAiStart === 'local-ai';
      const pegsOptions = scenario.allowedPegs
        .map(
          (value) =>
            `<option value="${value}" ${chinesePegs === value ? 'selected' : ''}>${value} pegs${
              value === scenario.defaultPegs ? ' · Default' : value === 6 ? ' · Sprint' : ' · Classic'
            }</option>`
        )
        .join('');
      const scenarioOptions = SCENARIO_LIST.map(
        (item) =>
          `<option value="${item.id}" ${item.id === chineseScenario ? 'selected' : ''}>${esc(item.label)}</option>`
      ).join('');
      const aiCount = scenario.seatCount - 1;
      const quick = getQuickOpponent('chinese-checkers');
      const quickPending = Boolean(quick && pendingAiStart === quick.id);
      const quickDisabled = !connected || pendingAiStart !== null;
      const quickHtml = quick
        ? `<button type="button" class="quick-play-btn cc-quick${quickPending ? ' is-pending' : ''}" data-action="quick-play" data-opponent-id="${escAttr(quick.id)}" ${quickDisabled ? 'disabled' : ''} aria-label="${escAttr(`Quick Play Classic against ${quick.name}, ${quickPending ? 'starting' : 'Regular AI'}`)}">
            <span class="quick-play-text">
              <span class="quick-play-title">${quickPending ? 'Starting…' : 'Quick Play'}</span>
              <span class="quick-play-sub">${esc(quick.name)} · Regular · Online table</span>
            </span>
          </button>`
        : '';
      quickBarEl.classList.remove('is-solo', 'is-solitaire', 'is-euchre');
      quickBarEl.classList.add('is-cc-setup');
      quickBarEl.innerHTML = `
        <div class="solitaire-setup cc-setup">
          <label class="sol-rule"><span>Scenario</span>
            <select id="cc-scenario" class="sol-select cc-select" aria-label="Chinese Checkers scenario" ${pending ? 'disabled' : ''}>${scenarioOptions}</select>
          </label>
          <label class="sol-rule"><span>Pegs</span>
            <select id="cc-pegs" class="sol-select cc-select" aria-label="Pegs per player" ${pending ? 'disabled' : ''}>${pegsOptions}</select>
          </label>
          <button type="button" class="quick-play-btn solitaire-start cc-start" data-action="start-chinese-ai" ${disabled ? 'disabled' : ''} aria-label="Play ${escAttr(scenario.label)} against ${aiCount} AI opponent${aiCount === 1 ? '' : 's'}">
            <span class="quick-play-text">
              <span class="quick-play-title">${pending ? 'Starting…' : 'Play vs AI'}</span>
              <span class="quick-play-sub">${esc(scenario.label)} · You + ${aiCount} AI${scenario.teams ? ' · Teams' : ''}</span>
            </span>
          </button>
          ${quickHtml}
        </div>`;
      hydratePortraits(quickBarEl);
      return;
    }
    if (gameId === EUCHRE_GAME) {
      const opponents = getOpponents(EUCHRE_GAME);
      const busy = !connected || pendingEuchreStart !== null;
      const pendingQuick = pendingEuchreStart === 'quick';
      const pendingConfig = pendingEuchreStart === 'configure';
      quickBarEl.classList.remove('is-solo', 'is-solitaire', 'is-cc-setup');
      quickBarEl.classList.add('is-euchre');
      const avatars = opponents
        .map((o) =>
          aiPortraitHtml(EUCHRE_GAME, o, {
            size: 30,
            className: 'ai-avatar euchre-quick-avatar',
            state: pendingQuick ? 'joining' : 'idle'
          })
        )
        .join('');
      quickBarEl.innerHTML = `
        <button type="button" class="quick-play-btn euchre-quick-play${pendingQuick ? ' is-pending' : ''}" data-action="euchre-quick-play" ${busy ? 'disabled' : ''} aria-label="Quick Play Euchre against three AI opponents">
          <span class="euchre-quick-avatars" aria-hidden="true">${avatars}</span>
          <span class="quick-play-text">
            <span class="quick-play-title">${pendingQuick ? 'Starting…' : 'Quick Play'}</span>
            <span class="quick-play-sub">You + Jester, Shuffles &amp; Bower</span>
          </span>
        </button>
        <button type="button" class="solo-btn euchre-configure-btn${pendingConfig ? ' is-pending' : ''}" data-action="euchre-configure" ${busy ? 'disabled' : ''} aria-label="Configure Euchre table">
          <span class="euchre-config-icon" aria-hidden="true">⚙</span>
          <span>${pendingConfig ? 'Starting…' : 'Configure Table'}</span>
        </button>`;
      hydratePortraits(quickBarEl);
      return;
    }
    if (GAMES[gameId]?.singlePlayer) {
      const disabled = !connected || pendingAiStart !== null;
      const pending = pendingAiStart === 'solitaire';
      quickBarEl.classList.remove('is-solo', 'is-euchre', 'is-cc-setup');
      quickBarEl.classList.add('is-solitaire');
      if (gameId !== 'solitaire') {
        quickBarEl.innerHTML = `
          <div class="solitaire-setup">
            <button type="button" class="quick-play-btn solitaire-start" data-action="start-solitaire" ${disabled ? 'disabled' : ''} aria-label="${escAttr(`Play ${GAMES[gameId].name}`)}">
              <span class="quick-play-text"><span class="quick-play-title">${pending ? 'Starting…' : 'Play'}</span><span class="quick-play-sub">${escAttr(GAMES[gameId].tagline || GAMES[gameId].name)}</span></span>
            </button>
          </div>`;
        hydratePortraits(quickBarEl);
        return;
      }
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
      hydratePortraits(quickBarEl);
      return;
    }
    const quick = getQuickOpponent(gameId);
    const solo = gameId === 'gem-miner';
    const busy = pendingAiStart !== null;
    const disabled = !connected || busy;
    const quickPending = busy && quick && pendingAiStart === quick.id;
    const quickHtml = quick
      ? `<button type="button" class="quick-play-btn${quickPending ? ' is-pending' : ''}" data-action="quick-play" data-opponent-id="${escAttr(quick.id)}" ${disabled ? 'disabled' : ''} aria-label="${escAttr(`Quick Play against ${quick.name}, ${quickPending ? 'starting' : 'Regular AI'}`)}">
          ${aiPortraitHtml(gameId, quick, { size: 34, className: 'ai-avatar', state: quickPending ? 'joining' : 'idle' })}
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
    quickBarEl.classList.remove('is-solitaire', 'is-euchre', 'is-cc-setup');
    hydratePortraits(quickBarEl);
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
    if (drawerSection) {
      drawerSection.hidden =
        getOpponents(gameId).length === 0 ||
        gameId === EUCHRE_GAME ||
        Boolean(GAMES[gameId]?.singlePlayer);
    }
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
      // Euchre and single-player AI tables are not created via invites.
      if (gameId === EUCHRE_GAME || GAMES[gameId]?.singlePlayer) return;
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
    const menu = ctx.ui.openContextMenu({ anchor: row, items, ariaLabel: `${player.nickname} actions` });
    if (menu?.panel) {
      const statusLabel = PLAYER_STATUS_LABELS[status] || 'Available';
      const portrait = portraitForPlayer(player, { size: 36, className: 'context-avatar' });
      menu.panel.insertAdjacentHTML(
        'afterbegin',
        `<div class="context-person" aria-hidden="true">${portrait}<span class="context-person-info"><strong>${esc(player.nickname)}</strong><span>${esc(statusLabel)}</span></span></div>`
      );
      hydratePortraits(menu.panel);
    }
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
    const isEuchre = gameId === EUCHRE_GAME;
    const fallbackSeats = isEuchre ? [null, null, null, null] : [null, null];
    const seats = Array.isArray(table.seats) ? table.seats : fallbackSeats;
    const singlePlayer = table.singlePlayer === true;
    const seatList = isEuchre
      ? seats.slice(0, 4)
      : singlePlayer
        ? seats.slice(0, 1)
        : seats.slice(0, 2);
    const seatHtml = (seat, index) => {
      const position = isEuchre ? EUCHRE_CARD_POSITIONS[index] || '' : '';
      const seatMeta = position
        ? ` data-seat-index="${index}" data-seat-label="${escAttr(position)}"`
        : '';
      const positionTag = position
        ? `<span class="mini-tag mini-tag-seat">${esc(position)}</span>`
        : '';
      if (!seat) {
        return `<li class="table-seat is-open"${seatMeta}><span class="seat-dot"></span><span class="table-seat-name">Open seat</span>${positionTag}</li>`;
      }
      if (isAiSeat(seat)) {
        const opponent =
          getOpponentById(seat.opponentId) ||
          getOpponents(gameId).find((o) => o.difficulty === seat.difficulty) ||
          null;
        const name = seat.nickname || opponent?.name || 'AI opponent';
        const avatar = seat.avatar || opponent?.avatar || '🤖';
        const difficulty = seat.difficulty || opponent?.difficulty || 'regular';
        const label = AI_DIFFICULTY_LABELS[difficulty] || difficulty;
        const portrait = aiPortraitHtml(
          gameId,
          { ...seat, id: seat.opponentId || opponent?.id, name, difficulty },
          { size: 20, className: 'ai-avatar ai-avatar-xs', state: 'idle' }
        );
        return `<li class="table-seat is-ai" data-ai-seat="1" data-difficulty="${escAttr(difficulty)}"${seatMeta}>
          ${portrait}<span class="ai-legacy-glyph" hidden>${esc(avatar)}</span>
          <span class="table-seat-name">${esc(name)}</span>
          ${positionTag}
          <span class="mini-tag ai-tag">AI · ${esc(label)}</span>
        </li>`;
      }
      const tags = [];
      if (seat.sessionId === table.hostSessionId) tags.push('<span class="mini-tag">Host</span>');
      if (seat.sessionId === me.sessionId && !seat.reserved) tags.push('<span class="mini-tag mini-tag-you">You</span>');
      if (seat.reserved) tags.push('<span class="mini-tag mini-tag-reserved">Invited</span>');
      if (position) tags.push(positionTag);
      const seatPortrait = portraitForPlayer(seat, {
        size: 20,
        className: 'table-seat-avatar',
        state: seat.reserved ? 'joining' : 'idle'
      });
      return `<li class="table-seat${seat.reserved ? ' is-reserved' : ''}"${seatMeta}>${seatPortrait}<span class="table-seat-name">${esc(seat.nickname || 'Player')}</span>${tags.join('')}</li>`;
    };

    let actionHtml;
    const openCount = Number.isFinite(table.open)
      ? table.open
      : seatList.filter((seat) => !seat).length;
    const meSeated = seats.some((seat) => seat && !seat.reserved && seat.sessionId === me.sessionId);
    if (meSeated) {
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="open" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId })}">Open table</a>`;
    } else if (table.status === TABLE_STATUS.WAITING && openCount > 0) {
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="join" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId, mode: 'join' })}">Join table</a>`;
    } else {
      const label = isEuchre
        ? table.status === TABLE_STATUS.WAITING
          ? 'Watch'
          : 'Observe'
        : table.status === TABLE_STATUS.PLAYING
          ? 'Observe'
          : table.status === TABLE_STATUS.FINISHED
            ? 'View board'
            : 'Watch';
      actionHtml = `<a class="btn btn-small btn-primary" data-table-action="watch" href="${ctx.router.urlFor({ view: 'table', game: gameId, tableId: table.tableId, mode: 'watch' })}">${label}</a>`;
    }

    return `
      <article class="table-card" data-table-id="${escAttr(table.tableId)}" data-game="${escAttr(gameId || '')}" data-status="${escAttr(table.status)}">
        <header class="table-card-head">
          <div class="table-card-title-wrap">
            <h3 class="table-card-title">Table ${esc(String(number))}</h3>
            <span class="badge badge-${escAttr(table.status)}">${esc(statusLabel)}</span>
          </div>
          <span class="table-card-preview" aria-hidden="true">${miniBoardSvg(gameId)}</span>
        </header>
        <ul class="table-card-seats">${seatList.map((seat, index) => seatHtml(seat, index)).join('')}</ul>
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
    hydratePortraits(tablesEl);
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

  function decorateInviteNotification(invite, handle) {
    const el = handle?.el;
    if (!el || !invite) return;
    const main = el.querySelector('.notification-main');
    if (!main) return;
    let host = main.querySelector('.notification-person');
    if (!host) {
      host = document.createElement('span');
      host.className = 'notification-person';
      main.insertBefore(host, main.firstChild);
    }
    const from = {
      sessionId: invite.fromSessionId || '',
      nickname: invite.fromName || 'Player',
      avatarRecipe:
        invite.fromAvatarRecipe ||
        invite.avatarRecipe ||
        invite.from?.avatarRecipe ||
        null
    };
    host.innerHTML = portraitForPerson(from, {
      gameId: invite.game || gameId,
      self: getIdentity(),
      size: 40,
      className: 'invite-avatar',
      decorative: true
    });
    hydratePortraits(host);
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
      decorateInviteNotification(invite, inviteNotification);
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
      decorateInviteNotification(invite, inviteNotification);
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
        decorateInviteNotification(state.invite, inviteNotification);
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
      decorateInviteNotification(state.invite, handle);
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
      center:
        GAMES[gameId]?.singlePlayer || gameId === EUCHRE_GAME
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
      right: [
        {
          id: 'rules',
          label: 'Rules',
          icon: 'book',
          title: `How to play ${GAMES[gameId]?.name || 'this game'}`,
          onClick: () => openRulesFor(ctx, gameId)
        }
      ]
    });
  }

  /* ------------------------------- Euchre setup --------------------------- */

  function clearPendingEuchreStart() {
    pendingEuchreStart = null;
    if (euchreTimer) {
      window.clearTimeout(euchreTimer);
      euchreTimer = null;
    }
  }

  function euchreConfigMarkup() {
    const opponents = getOpponents(EUCHRE_GAME);
    const pending = pendingEuchreStart !== null;
    const disabled = pending ? 'disabled' : '';
    const seatField = (pos) => {
      const current = euchreForm[pos.key];
      const options = [
        `<option value="open" ${current === 'open' ? 'selected' : ''}>Open seat (human)</option>`,
        ...opponents.map((o) => {
          const label = AI_DIFFICULTY_LABELS[o.difficulty] || o.difficulty;
          return `<option value="${escAttr(o.id)}" ${current === o.id ? 'selected' : ''}>${esc(o.avatar || '🤖')} ${esc(o.name)} · ${esc(label)} AI</option>`;
        })
      ].join('');
      return `<label class="euchre-config-field" for="euchre-seat-${pos.key}">
        <span class="euchre-config-label">${pos.label}</span>
        <select id="euchre-seat-${pos.key}" class="euchre-config-select" data-euchre-seat="${pos.index}" ${disabled}>${options}</select>
      </label>`;
    };
    return `<div class="euchre-config-body">
      <p class="euchre-config-hint">South is your seat. Pick an open human seat or an AI opponent for West, North and East.</p>
      <div class="euchre-config-seats">
        <div class="euchre-config-self"><span class="euchre-config-label">South</span><strong>You · Host</strong></div>
        ${EUCHRE_POSITIONS.map(seatField).join('')}
      </div>
      <fieldset class="euchre-config-rules">
        <legend>Rules</legend>
        <label class="euchre-config-field" for="euchre-target-score">
          <span class="euchre-config-label">Target score</span>
          <select id="euchre-target-score" class="euchre-config-select" data-euchre-rule="targetScore" ${disabled}>
            ${EUCHRE_TARGETS.map((v) => `<option value="${v}" ${Number(euchreForm.targetScore) === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <label class="euchre-config-field" for="euchre-loner-points">
          <span class="euchre-config-label">Loner points</span>
          <select id="euchre-loner-points" class="euchre-config-select" data-euchre-rule="lonerPoints" ${disabled || !euchreForm.allowAlone ? 'disabled' : ''}>
            ${EUCHRE_LONER_POINTS.map((v) => `<option value="${v}" ${Number(euchreForm.lonerPoints) === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <label class="euchre-config-toggle" for="euchre-stick-dealer">
          <input type="checkbox" id="euchre-stick-dealer" data-euchre-rule="stickDealer" ${euchreForm.stickDealer ? 'checked' : ''} ${disabled}>
          <span>Stick the dealer</span>
        </label>
        <label class="euchre-config-toggle" for="euchre-allow-alone">
          <input type="checkbox" id="euchre-allow-alone" data-euchre-rule="allowAlone" ${euchreForm.allowAlone ? 'checked' : ''} ${disabled}>
          <span>Allow lone hands</span>
        </label>
      </fieldset>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-euchre-cancel ${disabled}>Cancel</button>
        <button type="button" class="btn btn-primary" data-euchre-start ${disabled}>${pending ? 'Starting…' : 'Start table'}</button>
      </div>
    </div>`;
  }

  function readEuchreForm() {
    const panel = euchreModal?.panel;
    if (!panel) {
      euchreForm = { ...euchreForm };
      return euchreForm;
    }
    const form = { ...euchreForm };
    for (const pos of EUCHRE_POSITIONS) {
      const el = panel.querySelector(`[data-euchre-seat="${pos.index}"]`);
      if (el) form[pos.key] = el.value;
    }
    const targetEl = panel.querySelector('[data-euchre-rule="targetScore"]');
    const lonerEl = panel.querySelector('[data-euchre-rule="lonerPoints"]');
    const stickEl = panel.querySelector('[data-euchre-rule="stickDealer"]');
    const allowEl = panel.querySelector('[data-euchre-rule="allowAlone"]');
    const target = Number(targetEl?.value);
    const loner = Number(lonerEl?.value);
    form.targetScore = EUCHRE_TARGETS.includes(target) ? target : 10;
    form.lonerPoints = EUCHRE_LONER_POINTS.includes(loner) ? loner : 4;
    form.stickDealer = stickEl ? Boolean(stickEl.checked) : form.stickDealer;
    form.allowAlone = allowEl ? Boolean(allowEl.checked) : form.allowAlone;
    const validOpponents = new Set(getOpponents(EUCHRE_GAME).map((o) => o.id));
    for (const pos of EUCHRE_POSITIONS) {
      if (form[pos.key] !== 'open' && !validOpponents.has(form[pos.key])) form[pos.key] = 'open';
    }
    euchreForm = form;
    return form;
  }

  function refreshEuchreModal() {
    if (euchreModal?.isOpen()) euchreModal.setBody(euchreConfigMarkup());
  }

  function openEuchreConfigure() {
    if (!active || !connected || euchreModal?.isOpen() || pendingEuchreStart !== null) return;
    euchreForm = euchreDefaults();
    euchreModal = ctx.ui.openModal({
      title: 'Configure Euchre table',
      ariaLabel: 'Configure Euchre table',
      className: 'euchre-config-modal',
      dismissible: true,
      backdropClose: true,
      body: euchreConfigMarkup(),
      onClose: () => {
        euchreModal = null;
        if (pendingEuchreStart !== null) {
          clearPendingEuchreStart();
          renderQuickBar();
        }
      }
    });
    euchreModal.panel.addEventListener('change', (event) => {
      if (!euchreModal?.isOpen()) return;
      const target = event.target;
      readEuchreForm();
      if (target instanceof HTMLElement && target.matches('[data-euchre-rule="allowAlone"]')) {
        const lonerEl = euchreModal.panel.querySelector('[data-euchre-rule="lonerPoints"]');
        if (lonerEl instanceof HTMLSelectElement) {
          lonerEl.disabled = !euchreForm.allowAlone || pendingEuchreStart !== null;
        }
      }
    });
    euchreModal.panel.addEventListener('click', (event) => {
      if (event.target.closest('[data-euchre-cancel]')) {
        euchreModal?.close();
        return;
      }
      const startBtn = event.target.closest('[data-euchre-start]');
      if (startBtn && !startBtn.disabled) {
        if (pendingEuchreStart !== null) return;
        const form = readEuchreForm();
        startEuchreTable({
          mode: 'configure',
          seatConfig: euchreSeatConfigFromValues(form),
          options: euchreOptionsFromValues(form)
        });
      }
    });
  }

  function startEuchreTable({ mode = 'quick', seatConfig, options }) {
    if (!connected || pendingEuchreStart !== null || !gameId || !isGameId(gameId)) return;
    pendingEuchreStart = mode;
    renderQuickBar();
    refreshEuchreModal();
    if (
      !ctx.wire.sendLobby({
        type: LOBBY_IN.START_EUCHRE_TABLE,
        game: EUCHRE_GAME,
        options,
        seatConfig
      })
    ) {
      clearPendingEuchreStart();
      renderQuickBar();
      refreshEuchreModal();
      ctx.ui.toast('Still connecting…', { tone: 'error' });
      return;
    }
    euchreTimer = window.setTimeout(() => {
      clearPendingEuchreStart();
      renderQuickBar();
      refreshEuchreModal();
      ctx.wire.sendLobby({ type: LOBBY_IN.RESYNC });
    }, 8000);
  }

  function startEuchreQuick() {
    if (pendingEuchreStart !== null) return;
    const form = euchreDefaults();
    euchreForm = form;
    startEuchreTable({
      mode: 'quick',
      seatConfig: euchreSeatConfigFromValues(form),
      options: euchreOptionsFromValues(form)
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

  function startLocalAi() {
    if (!connected || pendingAiStart !== null || !gameId || !isGameId(gameId)) return;
    pendingAiStart = 'local-ai';
    renderQuickBar();
    if (!ctx.wire.sendLobby({ type: LOBBY_IN.START_SOLO_TABLE, game: gameId, options: {} })) {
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

  function startChineseAi() {
    if (!connected || pendingAiStart !== null || gameId !== 'chinese-checkers') return;
    const scenario = SCENARIOS[chineseScenario] || SCENARIOS.classic;
    if (!scenario.allowedPegs.includes(chinesePegs)) chinesePegs = scenario.defaultPegs;
    pendingAiStart = 'local-ai';
    renderQuickBar();
    if (
      !ctx.wire.sendLobby({
        type: LOBBY_IN.START_SOLO_TABLE,
        game: 'chinese-checkers',
        options: { scenario: chineseScenario, pegs: chinesePegs }
      })
    ) {
      clearPendingAiStart();
      renderAiLists();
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

  /* -------------------------------- Intent ------------------------------- */

  function readIntentParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('intent');
      return raw === 'quick' || raw === 'create' || raw === 'solo' ? raw : null;
    } catch {
      return null;
    }
  }

  function clearIntentParam() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('intent')) return;
      url.searchParams.delete('intent');
      window.history.replaceState(
        window.history.state,
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
    } catch {
      // ignore history failures
    }
  }

  function executeIntent(intent) {
    if (!active || !isGameId(gameId)) return;
    if (intent === 'quick') {
      if (gameId === EUCHRE_GAME) {
        startEuchreQuick();
        return;
      }
      if (gameId === 'solitaire') {
        startSolitaire({ drawCount: 1, redeals: -1 });
        return;
      }
      if (GAMES[gameId]?.singlePlayer && GAMES[gameId]?.localAi) {
        startLocalAi();
        return;
      }
      if (GAMES[gameId]?.singlePlayer) {
        startSolitaire({});
        return;
      }
      const quick = getQuickOpponent(gameId);
      if (quick) startAiMatch(quick.id);
      return;
    }
    if (intent === 'create') {
      if (gameId === EUCHRE_GAME) {
        openEuchreConfigure();
        return;
      }
      if (GAMES[gameId]?.singlePlayer) return;
      createTable();
      return;
    }
    if (intent === 'solo') {
      if (gameId === 'gem-miner') {
        ctx.navigate({ view: 'table', game: 'gem-miner', mode: 'solo' });
        return;
      }
      if (gameId === 'solitaire') {
        startSolitaire({ drawCount: 1, redeals: -1 });
        return;
      }
      if (GAMES[gameId]?.singlePlayer && GAMES[gameId]?.localAi) {
        startLocalAi();
        return;
      }
      if (GAMES[gameId]?.singlePlayer) {
        startSolitaire({});
        return;
      }
      if (gameId !== EUCHRE_GAME) createTable();
    }
  }

  function maybeRunIntent() {
    if (intentHandled || !pendingIntent || !connected || !loaded || !active) return;
    const intent = pendingIntent;
    pendingIntent = null;
    intentHandled = true;
    clearIntentParam();
    window.setTimeout(() => {
      if (active) executeIntent(intent);
    }, 0);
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
        clearPendingEuchreStart();
        renderAll();
        refreshEuchreModal();
        syncInviteNotification();
        maybeRunIntent();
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
        clearPendingEuchreStart();
        if (msg.game && msg.tableId) {
          if (euchreModal?.isOpen()) {
            const modal = euchreModal;
            euchreModal = null;
            modal.close({ immediate: true });
          }
          ctx.navigate({ view: 'table', game: msg.game, tableId: msg.tableId });
        } else {
          renderAll();
          refreshEuchreModal();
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
        clearPendingEuchreStart();
        clearTimeout(inviteActionTimer);
        updateActionBar();
        renderAll();
        refreshEuchreModal();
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
    clearPendingEuchreStart();
    if (euchreModal?.isOpen()) {
      const modal = euchreModal;
      euchreModal = null;
      modal.close({ immediate: true });
    }
    euchreModal = null;
    state = { you: null, players: [], tables: [], invite: null };
    dismissedInviteKey = '';
    lastInviteKey = '';
    pendingIntent = readIntentParam();
    intentHandled = false;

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

    const { sessionId, nickname, avatarRecipe, playerId } = getIdentity();
    ctx.wire.connectLobby({
      game: gameId,
      session: sessionId,
      name: nickname,
      avatar: serializeAvatarForWire(avatarRecipe),
      playerId,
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
          clearPendingEuchreStart();
          renderAiLists();
          renderQuickBar();
          updateActionBar();
          refreshEuchreModal();
          syncInviteNotification();
        },
        onMessage: handleMessage
      }
    });
  }

  function deactivate() {
    active = false;
    pendingIntent = null;
    intentHandled = false;
    clearTimeout(createTimer);
    clearTimeout(inviteActionTimer);
    clearPendingAiStart();
    clearPendingEuchreStart();
    createTimer = null;
    inviteActionTimer = null;
    closeInviteNotification();
    if (playersDrawer?.isOpen()) playersDrawer.close({ immediate: true });
    playersDrawer = null;
    if (euchreModal?.isOpen()) euchreModal.close({ immediate: true });
    euchreModal = null;
    ctx.wire.disconnectLobby();
    ctx.shell.clearActions();
  }

  function onConnectionChange() {
    if (!active || !isGameId(gameId)) return;
    connected = !!ctx.wire.lobby && ctx.wire.lobby.status === 'online';
    clearPendingAiStart();
    clearPendingEuchreStart();
    renderAiLists();
    renderQuickBar();
    updateActionBar();
    refreshEuchreModal();
    syncInviteNotification();
  }

  function refreshIdentity() {
    if (!active || !isGameId(gameId)) return;
    const identity = getIdentity();
    const { sessionId, nickname, avatarRecipe, playerId } = identity;
    if (state.you) state.you = { ...state.you, avatarRecipe };
    renderAll();
    // Reconnect with the same session id, player id and new display name/avatar.
    ctx.wire.connectLobby({
      game: gameId,
      session: sessionId,
      name: nickname,
      avatar: serializeAvatarForWire(avatarRecipe),
      playerId,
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
          clearPendingEuchreStart();
          renderAiLists();
          renderQuickBar();
          updateActionBar();
          refreshEuchreModal();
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

  quickBarEl?.addEventListener('change', (event) => {
    if (gameId !== 'chinese-checkers') return;
    const target = event.target;
    if (!target || typeof target.id !== 'string') return;
    if (target.id === 'cc-scenario') {
      if (!SCENARIOS[target.value]) return;
      chineseScenario = target.value;
      const scenario = SCENARIOS[chineseScenario];
      if (scenario) chinesePegs = scenario.defaultPegs;
      renderQuickBar();
    } else if (target.id === 'cc-pegs') {
      const scenario = SCENARIOS[chineseScenario] || SCENARIOS.classic;
      const value = Number(target.value);
      if (scenario.allowedPegs.includes(value)) chinesePegs = value;
    }
  });

  quickBarEl?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    if (btn.dataset.action === 'quick-play') {
      startAiMatch(btn.dataset.opponentId);
    } else if (btn.dataset.action === 'euchre-quick-play') {
      startEuchreQuick();
    } else if (btn.dataset.action === 'euchre-configure') {
      openEuchreConfigure();
    } else if (btn.dataset.action === 'solo') {
      ctx.navigate({ view: 'table', game: 'gem-miner', mode: 'solo' });
    } else if (btn.dataset.action === 'play-local-ai') {
      startLocalAi();
    } else if (btn.dataset.action === 'start-chinese-ai') {
      startChineseAi();
    } else if (btn.dataset.action === 'start-solitaire') {
      if (gameId === 'solitaire') {
        const drawEl = quickBarEl.querySelector('#sol-draw');
        const redealsEl = quickBarEl.querySelector('#sol-redeals');
        const options = {
          drawCount: Number(drawEl?.value) === 3 ? 3 : 1,
          redeals: Number(redealsEl?.value)
        };
        startSolitaire(options);
      } else {
        startSolitaire({});
      }
    }
  });

  bindPlayerList(root.querySelector('.lobby-layout'));
  bindAiList(sidebarEl);
  window.addEventListener('resize', () => {
    if (active) updateActionBar();
  });

  return { root, activate, deactivate, onConnectionChange, refreshIdentity };
}
