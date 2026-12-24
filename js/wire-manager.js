// Owns every Wire connection independently of views: one HTTP summary feed for
// the catalog, the active lobby presence socket, and the active table socket.
import { GAME_IDS } from '../shared/protocol.js';
import { WIRE_URL } from './config.js';
import { WireSocket } from './wire.js';

export function summaryFeedUrl(base = WIRE_URL) {
  const raw = String(base || '');
  let httpBase = raw;
  if (/^wss:/i.test(raw)) httpBase = raw.replace(/^wss:/i, 'https:');
  else if (/^ws:/i.test(raw)) httpBase = raw.replace(/^ws:/i, 'http:');
  return `${httpBase.replace(/\/+$/, '')}/api/summary`;
}

function serializeAvatar(avatar) {
  if (avatar === undefined || avatar === null) return undefined;
  if (typeof avatar === 'string') return avatar.trim() ? avatar : undefined;
  try {
    const encoded = JSON.stringify(avatar);
    return encoded && encoded !== 'null' ? encoded : undefined;
  } catch {
    return undefined;
  }
}

export class WireManager {
  constructor(options = {}) {
    this.observers = new Map();
    this.lobby = null;
    this.table = null;
    this.activeView = 'home';
    this.activeGame = null;
    this.onHubUpdate = null;
    this.onStatusChange = null;
    this._lastStatus = '';

    this.summaryIntervalMs = Number.isFinite(options.summaryIntervalMs)
      ? Math.max(10, options.summaryIntervalMs)
      : 9000;
    this.summaryBackoffMinMs = Number.isFinite(options.summaryBackoffMinMs)
      ? Math.max(5, options.summaryBackoffMinMs)
      : 1000;
    this.summaryBackoffMaxMs = Number.isFinite(options.summaryBackoffMaxMs)
      ? Math.max(this.summaryBackoffMinMs, options.summaryBackoffMaxMs)
      : 30000;
    this.summaryTimeoutMs = Number.isFinite(options.summaryTimeoutMs)
      ? Math.max(1, options.summaryTimeoutMs)
      : 12000;

    this.summaryMetrics = {
      requests: 0,
      successes: 0,
      failures: 0,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastLatencyMs: null,
      lastError: null,
      lastGames: 0,
      status: 'idle',
      triggers: {}
    };
    this._summaryStarted = false;
    this._summaryRunId = 0;
    this._summaryTimer = null;
    this._summaryInFlight = false;
    this._summaryQueued = false;
    this._summaryPromise = null;
    this._summaryController = null;
    this._summaryStatus = 'idle';
    this._summaryEverOnline = false;
    this._feedListeners = null;
  }

  /* ----------------------------- Summary feed ---------------------------- */

  startHubObservers(onUpdate) {
    this.onHubUpdate = onUpdate;
    for (const id of GAME_IDS) {
      if (this.observers.has(id)) continue;
      this.observers.set(id, {
        game: id,
        status: this._summaryStarted ? this._summaryStatus : 'connecting',
        summary: null,
        socket: null
      });
    }
    if (this._summaryStarted) {
      return this.refreshSummaryFeed('manual');
    }
    this._summaryStarted = true;
    this._summaryEverOnline = false;
    this._summaryRunId++;
    this._queueInitialStatus();
    this._attachFeedListeners();
    return this.refreshSummaryFeed('immediate');
  }

  startSummaryFeed(onUpdate) {
    this.startHubObservers(onUpdate);
  }

  stopHubObservers() {
    this._summaryStarted = false;
    this._summaryRunId++;
    if (this._summaryTimer) {
      clearTimeout(this._summaryTimer);
      this._summaryTimer = null;
    }
    this._summaryQueued = false;
    if (this._summaryController) {
      try {
        this._summaryController.abort();
      } catch {
        // ignore
      }
      this._summaryController = null;
    }
    this._summaryInFlight = false;
    this._summaryPromise = null;
    this._detachFeedListeners();
    if (this._summaryStatus !== 'idle') {
      this._summaryStatus = 'idle';
      this.summaryMetrics.status = 'idle';
      for (const entry of this.observers.values()) entry.status = 'offline';
      this._emitStatus();
    }
  }

  stopSummaryFeed() {
    this.stopHubObservers();
  }

  refreshSummaryFeed(reason = 'manual') {
    if (!this._summaryStarted) return Promise.resolve(false);
    this.summaryMetrics.triggers[reason] = (this.summaryMetrics.triggers[reason] || 0) + 1;
    if (this._summaryInFlight) {
      this._summaryQueued = true;
      return this._summaryPromise || Promise.resolve(false);
    }
    return this._runSummaryFetch(reason);
  }

  getSummaryMetrics() {
    return {
      ...this.summaryMetrics,
      triggers: { ...this.summaryMetrics.triggers }
    };
  }

  getSummaryFeedMetrics() {
    return this.getSummaryMetrics();
  }

  _queueInitialStatus() {
    this._setSummaryFeedStatus('connecting');
  }

  _attachFeedListeners() {
    if (this._feedListeners) return;
    const listeners = {};
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVisibility = () => {
        if (document.visibilityState === 'hidden' || document.hidden === true) return;
        this.refreshSummaryFeed('visibility');
      };
      document.addEventListener('visibilitychange', onVisibility);
      listeners.document = { type: 'visibilitychange', handler: onVisibility };
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onOnline = () => this.refreshSummaryFeed('online');
      window.addEventListener('online', onOnline);
      listeners.window = { type: 'online', handler: onOnline };
    }
    this._feedListeners = listeners;
  }

  _detachFeedListeners() {
    const listeners = this._feedListeners;
    this._feedListeners = null;
    if (!listeners) return;
    try {
      if (listeners.document && typeof document !== 'undefined') {
        document.removeEventListener?.(listeners.document.type, listeners.document.handler);
      }
      if (listeners.window && typeof window !== 'undefined') {
        window.removeEventListener?.(listeners.window.type, listeners.window.handler);
      }
    } catch {
      // ignore cleanup failures
    }
  }

  _setSummaryFeedStatus(status) {
    const changed = this._summaryStatus !== status;
    this._summaryStatus = status;
    this.summaryMetrics.status = status;
    for (const entry of this.observers.values()) entry.status = status;
    if (changed) this._emitStatus();
  }

  _scheduleSummaryDelay(delay) {
    if (!this._summaryStarted) return;
    if (this._summaryTimer) clearTimeout(this._summaryTimer);
    const timer = setTimeout(() => {
      this._summaryTimer = null;
      if (!this._summaryStarted) return;
      this.refreshSummaryFeed('interval');
    }, Math.max(0, delay));
    if (timer && typeof timer.unref === 'function') timer.unref();
    this._summaryTimer = timer;
  }

  _scheduleSummaryAfterResult(ok, failures, immediate) {
    if (!this._summaryStarted) return;
    if (ok) {
      this._scheduleSummaryDelay(immediate ? 0 : this.summaryIntervalMs);
      return;
    }
    const backoff = Math.min(
      this.summaryBackoffMaxMs,
      this.summaryBackoffMinMs * Math.pow(2, Math.max(0, failures - 1))
    );
    this._scheduleSummaryDelay(immediate ? 0 : backoff);
  }

  _runSummaryFetch() {
    if (!this._summaryStarted) return Promise.resolve(false);
    if (this._summaryTimer) {
      clearTimeout(this._summaryTimer);
      this._summaryTimer = null;
    }
    const runId = this._summaryRunId;
    const startedAt = Date.now();
    this._summaryInFlight = true;
    this.summaryMetrics.requests++;
    this.summaryMetrics.lastAttemptAt = startedAt;

    const promise = (async () => {
      let ok = false;
      let payload = null;
      let error = null;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      this._summaryController = controller;
      let timeoutId = null;
      if (controller && this.summaryTimeoutMs > 0) {
        timeoutId = setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // ignore
          }
        }, this.summaryTimeoutMs);
        if (timeoutId && typeof timeoutId.unref === 'function') timeoutId.unref();
      }
      try {
        if (typeof fetch !== 'function') throw new Error('fetch unavailable');
        const response = await fetch(summaryFeedUrl(), {
          method: 'GET',
          headers: { accept: 'application/json' },
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });
        if (!response || !response.ok) {
          throw new Error(`HTTP ${response ? response.status : 'error'}`);
        }
        const data = await response.json();
        if (!data || data.ok !== true || !data.summaries || typeof data.summaries !== 'object') {
          throw new Error('Invalid summary payload');
        }
        payload = data.summaries;
        ok = true;
      } catch (err) {
        error = err;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        if (this._summaryController === controller) this._summaryController = null;
      }

      if (runId !== this._summaryRunId || !this._summaryStarted) {
        return false;
      }

      this._summaryInFlight = false;
      const queued = this._summaryQueued;
      this._summaryQueued = false;

      if (ok) {
        const finishedAt = Date.now();
        this.summaryMetrics.successes++;
        this.summaryMetrics.consecutiveFailures = 0;
        this.summaryMetrics.lastSuccessAt = finishedAt;
        this.summaryMetrics.lastLatencyMs = Math.max(0, finishedAt - startedAt);
        this.summaryMetrics.lastError = null;
        this.summaryMetrics.lastGames = Object.keys(payload).length;
        this._summaryEverOnline = true;
        this._setSummaryFeedStatus('online');
        for (const [game, entry] of this.observers) {
          const summary = payload[game];
          if (!summary || typeof summary !== 'object') continue;
          entry.summary = summary;
          try {
            this.onHubUpdate?.(game, summary);
          } catch {
            // A listener error must not break the feed.
          }
          this._dispatchSummaryEvent(game, summary);
        }
        this._scheduleSummaryAfterResult(true, 0, queued);
        return true;
      }

      const failures = ++this.summaryMetrics.consecutiveFailures;
      this.summaryMetrics.failures++;
      this.summaryMetrics.lastError =
        error && error.message ? error.message : String(error || 'Summary feed failed');
      this._setSummaryFeedStatus(this._summaryEverOnline ? 'reconnecting' : 'offline');
      this._scheduleSummaryAfterResult(false, failures, queued && failures < 3);
      return false;
    })();

    this._summaryPromise = promise;
    promise.finally(() => {
      if (this._summaryPromise === promise) this._summaryPromise = null;
    });
    return promise;
  }

  _dispatchSummaryEvent(game, summary) {
    const target = typeof window !== 'undefined' ? window : globalThis;
    if (!target || typeof target.dispatchEvent !== 'function') return;
    const detail = { game, summary };
    const EventCtor = target.CustomEvent || globalThis.CustomEvent;
    let event = null;
    if (typeof EventCtor === 'function') {
      try {
        event = new EventCtor('lodalite:summary', { detail });
      } catch {
        event = null;
      }
    }
    if (!event) event = { type: 'lodalite:summary', detail };
    try {
      target.dispatchEvent(event);
    } catch {
      // A misbehaving external listener must never affect the app.
    }
  }

  getSummary(game) {
    return this.observers.get(game)?.summary || null;
  }

  getObserverStatus(game) {
    return this.observers.get(game)?.status || 'offline';
  }

  /* ------------------------------ Lobby socket --------------------------- */

  connectLobby({ game, session, name, avatar, handlers = {} }) {
    if (this.lobby) this._closeLobbySocket();
    const avatarParam = serializeAvatar(avatar);
    const entry = {
      game,
      session,
      name,
      avatar: avatarParam,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.lobby = entry;
    const params = { game, session, name };
    if (avatarParam) params.avatar = avatarParam;
    entry.socket = new WireSocket(
      '/ws/lobby',
      params,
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
      avatar: entry.avatar,
      handlers: entry.handlers
    };
    this._closeLobbySocket();
    this.connectLobby(params);
  }

  /* ------------------------------ Table socket --------------------------- */

  connectTable({ game, tableId, mode = 'visitor', session, name, avatar, handlers = {} }) {
    if (this.table) this._closeTableSocket();
    const avatarParam = serializeAvatar(avatar);
    const entry = {
      game,
      tableId,
      mode,
      session,
      name,
      avatar: avatarParam,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.table = entry;
    const params = { game, table: tableId, session, name, mode };
    if (avatarParam) params.avatar = avatarParam;
    entry.socket = new WireSocket(
      '/ws/table',
      params,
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
      avatar: entry.avatar,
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
