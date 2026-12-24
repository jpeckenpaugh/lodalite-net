// Owns every Wire WebSocket independently of views: hub observers, the active
// lobby presence socket, and the active table socket.
import { GAME_IDS, LOBBY_OUT } from '../shared/protocol.js';
import { WireSocket } from './wire.js';

export class WireManager {
  constructor() {
    this.observers = new Map();
    this.lobby = null;
    this.table = null;
    this.activeView = 'home';
    this.activeGame = null;
    this.onHubUpdate = null;
    this.onStatusChange = null;
    this._lastStatus = '';
  }

  /* ----------------------------- Hub observers --------------------------- */

  startHubObservers(onUpdate) {
    this.onHubUpdate = onUpdate;
    for (const id of GAME_IDS) {
      if (this.observers.has(id)) continue;
      const entry = { game: id, status: 'connecting', summary: null, socket: null };
      this.observers.set(id, entry);
      entry.socket = new WireSocket(
        '/ws/lobby',
        { game: id, hub: '1' },
        {
          autoReconnect: true,
          onOpen: () => {
            if (this.observers.get(id) !== entry) return;
            entry.status = 'online';
            this._emitStatus();
          },
          onClose: (_event, wasManual) => {
            if (this.observers.get(id) !== entry || wasManual) return;
            entry.status = 'reconnecting';
            this._emitStatus();
          },
          onError: () => {
            if (this.observers.get(id) !== entry) return;
            if (entry.status === 'online') return;
            entry.status = 'offline';
            this._emitStatus();
          },
          onMessage: (msg) => {
            if (this.observers.get(id) !== entry) return;
            if (
              (msg.type === LOBBY_OUT.SUMMARY || msg.type === LOBBY_OUT.LOBBY_STATE) &&
              msg.summary &&
              typeof msg.summary === 'object'
            ) {
              entry.summary = msg.summary;
              this.onHubUpdate?.(id, entry.summary);
            }
          }
        }
      );
    }
  }

  getSummary(game) {
    return this.observers.get(game)?.summary || null;
  }

  getObserverStatus(game) {
    return this.observers.get(game)?.status || 'offline';
  }

  /* ------------------------------ Lobby socket --------------------------- */

  connectLobby({ game, session, name, handlers = {} }) {
    if (this.lobby) this._closeLobbySocket();
    const entry = {
      game,
      session,
      name,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.lobby = entry;
    entry.socket = new WireSocket(
      '/ws/lobby',
      { game, session, name },
      {
        autoReconnect: true,
        onOpen: () => {
          if (this.lobby !== entry) return;
          entry.status = 'online';
          handlers.onOpen?.();
          this._emitStatus();
        },
        onClose: (event, wasManual) => {
          if (this.lobby !== entry) return;
          if (wasManual) return;
          entry.status = 'reconnecting';
          handlers.onClose?.(event);
          this._emitStatus();
        },
        onError: () => {
          if (this.lobby !== entry) return;
          handlers.onError?.();
        },
        onMessage: (msg) => {
          if (this.lobby !== entry) return;
          handlers.onMessage?.(msg);
        }
      }
    );
    this._emitStatus();
    return entry.socket;
  }

  _closeLobbySocket() {
    const old = this.lobby;
    this.lobby = null;
    try {
      old?.socket?.close();
    } catch {
      // ignore
    }
  }

  disconnectLobby() {
    if (!this.lobby) return;
    this._closeLobbySocket();
    this._emitStatus();
  }

  sendLobby(message) {
    if (!this.lobby?.socket) return false;
    return this.lobby.socket.send(message);
  }

  reconnectLobby() {
    const entry = this.lobby;
    if (!entry) return;
    const params = {
      game: entry.game,
      session: entry.session,
      name: entry.name,
      handlers: entry.handlers
    };
    this._closeLobbySocket();
    this.connectLobby(params);
  }

  /* ------------------------------ Table socket --------------------------- */

  connectTable({ game, tableId, mode = 'visitor', session, name, handlers = {} }) {
    if (this.table) this._closeTableSocket();
    const entry = {
      game,
      tableId,
      mode,
      session,
      name,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.table = entry;
    entry.socket = new WireSocket(
      '/ws/table',
      { game, table: tableId, session, name, mode },
      {
        autoReconnect: false,
        onOpen: () => {
          if (this.table !== entry) return;
          entry.status = 'online';
          handlers.onOpen?.();
          this._emitStatus();
        },
        onClose: (event, wasManual) => {
          if (this.table !== entry) return;
          entry.status = wasManual ? 'offline' : 'disconnected';
          handlers.onClose?.(event, wasManual);
          this._emitStatus();
        },
        onError: () => {
          if (this.table !== entry) return;
          handlers.onError?.();
        },
        onMessage: (msg) => {
          if (this.table !== entry) return;
          handlers.onMessage?.(msg);
        }
      }
    );
    this._emitStatus();
    return entry.socket;
  }

  _closeTableSocket() {
    const old = this.table;
    this.table = null;
    try {
      old?.socket?.close();
    } catch {
      // ignore
    }
  }

  disconnectTable() {
    if (!this.table) return;
    this._closeTableSocket();
    this._emitStatus();
  }

  sendTable(message) {
    if (!this.table?.socket) return false;
    return this.table.socket.send(message);
  }

  reconnectTable() {
    const entry = this.table;
    if (!entry) return;
    const params = {
      game: entry.game,
      tableId: entry.tableId,
      mode: entry.mode,
      session: entry.session,
      name: entry.name,
      handlers: entry.handlers
    };
    this._closeTableSocket();
    this.connectTable(params);
  }

  /* ----------------------------- Active status --------------------------- */

  setActiveView(view, game = null) {
    this.activeView = view;
    this.activeGame = game;
    this._emitStatus();
  }

  computeStatus() {
    if (this.activeView === 'table' && this.table) {
      return this.table.status;
    }
    if (this.activeView === 'lobby' && this.lobby) {
      return this.lobby.status;
    }
    const statuses = [...this.observers.values()].map((o) => o.status);
    if (!statuses.length) return 'connecting';
    if (statuses.every((s) => s === 'online')) return 'online';
    if (statuses.some((s) => s === 'online')) return 'connecting';
    if (statuses.some((s) => s === 'reconnecting')) return 'reconnecting';
    if (statuses.some((s) => s === 'connecting')) return 'connecting';
    return 'offline';
  }

  _emitStatus() {
    const state = this.computeStatus();
    if (state === this._lastStatus) return;
    this._lastStatus = state;
    this.onStatusChange?.(state);
  }
}
