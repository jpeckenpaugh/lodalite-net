// Home view: console-library style game selection tiles with live counts.
import { GAMES, GAME_IDS } from '../../shared/protocol.js';
import { gameArt } from '../art.js';
import { esc, escAttr, plural } from '../util.js';

export function createHomeView({ root, ctx }) {
  root.innerHTML = `<div class="home-wrap"><div id="game-grid" class="game-grid" aria-label="Games"></div></div>`;
  const grid = root.querySelector('#game-grid');
  let active = false;

  function tileHtml(game) {
    const id = escAttr(game.id);
    return `
      <a class="game-tile" href="${ctx.router.urlFor({ view: 'lobby', game: game.id })}" data-game="${id}">
        <span class="game-tile-art" aria-hidden="true">${gameArt(game.id)}</span>
        <span class="game-tile-status" data-tile-status data-state="connecting" title="Connecting" aria-label="Connection: connecting"></span>
        <span class="game-tile-copy">
          <h2 class="game-tile-title">${esc(game.name)}</h2>
          <span class="game-tile-meta">
            <span class="tile-stat"><strong data-count="players">—</strong><span>Players</span></span>
            <span class="tile-stat"><strong data-count="open">—</strong><span>Open tables</span></span>
          </span>
        </span>
      </a>`;
  }

  function applySummary(gameId, summary) {
    const tile = grid.querySelector(`.game-tile[data-game="${gameId}"]`);
    if (!tile) return;
    const playersEl = tile.querySelector('[data-count="players"]');
    const openEl = tile.querySelector('[data-count="open"]');
    if (summary && typeof summary === 'object') {
      const players = Number.isFinite(summary.players) ? Math.max(0, Math.trunc(summary.players)) : null;
      const open = Number.isFinite(summary.openTables) ? Math.max(0, Math.trunc(summary.openTables)) : null;
      if (playersEl) playersEl.textContent = players === null ? '—' : String(players);
      if (openEl) openEl.textContent = open === null ? '—' : String(open);
    }
    const status = ctx.wire.getObserverStatus(gameId);
    const statusEl = tile.querySelector('[data-tile-status]');
    if (statusEl) {
      statusEl.dataset.state = status;
      const label = status === 'online' ? 'Live counts' : status === 'reconnecting' ? 'Reconnecting' : status === 'offline' ? 'Offline' : 'Connecting';
      statusEl.title = label;
      statusEl.setAttribute('aria-label', label);
    }
  }

  function render() {
    grid.innerHTML = GAME_IDS.map((id) => tileHtml(GAMES[id])).join('');
    for (const id of GAME_IDS) applySummary(id, ctx.wire.getSummary(id));
  }

  function activate() {
    active = true;
    render();
    ctx.shell.setContextTitle('');
    ctx.shell.clearActions();
  }

  function deactivate() {
    active = false;
  }

  function onSummary(gameId, summary) {
    if (!active) return;
    applySummary(gameId, summary);
  }

  function onConnectionChange() {
    if (!active) return;
    for (const id of GAME_IDS) applySummary(id, ctx.wire.getSummary(id));
  }

  function updateTitle() {
    document.title = 'Lodalite — Tic-Tac-Toe, Checkers, Chess, Gem Miner, Xiangqi, Siziqi & Solitaire';
  }

  return { root, activate, deactivate, onSummary, onConnectionChange, updateTitle };
}
