// Owns every Wire connection independently of views: one HTTP summary feed for
// the catalog, the active lobby presence socket, and the active table socket.
import { GAME_IDS } from '../shared/protocol.js';
import { WIRE_URL } from './config.js';
import { WireSocket } from './wire.js';

function wireHttpBase(base = WIRE_URL) {
  const raw = String(base || '');
  if (/^wss:/i.test(raw)) return raw.replace(/^wss:/i, 'https:').replace(/\/+$/, '');
  if (/^ws:/i.test(raw)) return raw.replace(/^ws:/i, 'http:').replace(/\/+$/, '');
  return raw.replace(/\/+$/, '');
}

export function summaryFeedUrl(base = WIRE_URL) {
  return `${wireHttpBase(base)}/api/summary?shared=1`;
}

export function presenceEndpoint(base = WIRE_URL) {
  return `${wireHttpBase(base)}/api/presence`;
}

const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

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

function serializePlayerId(playerId) {
  if (typeof playerId !== 'string') return undefined;
  const trimmed = playerId.trim();
  return PLAYER_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

function normalizeSocialPayload(payload) {
  const players = Array.isArray(payload && payload.players)
    ? payload.players
        .filter((player) => player && typeof player === 'object')
        .map((player) => ({ ...player }))
    : [];
  const tables = Array.isArray(payload && payload.tables)
    ? payload.tables
        .filter((table) => table && typeof table === 'object')
        .map((table) => ({
          ...table,
          seats: Array.isArray(table.seats)
            ? table.seats.map((seat) => (seat && typeof seat === 'object' ? { ...seat } : seat))
            : []
        }))
    : [];
  return { players, tables };
}

export class WireManager {
  constructor(options = {}) {
    this.observers = new Map();
    this.social = { players: [], tables: [] };
    this._socialKey = '';
    this.lobby = null;
    this.table = null;
    this.activeView = 'home';
    this.activeGame = null;
    this.onHubUpdate = null;
    this.onStatusChange = null;
    this._lastStatus = '';

    this.summaryIntervalMs = Number.isFinite(options.summaryIntervalMs)
      ? Math.max(10, options.summaryIntervalMs)
      : 30000;
    this.presenceIntervalMs = Number.isFinite(options.presenceIntervalMs)
      ? Math.max(10, options.presenceIntervalMs)
      : 20000;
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
      lastPlayers: 0,
      lastTables: 0,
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
    this._presenceIdentity = null;
    this._presenceListeners = null;
    this._presenceTimer = null;
    this._summaryDeferred = false;
    this._hubSocket = null;
    this._hubConnected = false;
    this._hubEverConnected = false;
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
    if (this._presenceIdentity) this._attachPresenceListeners();
    if (this._summaryStarted) {
      return this.refreshSummaryFeed('manual');
    }
    this._summaryStarted = true;
    this._summaryEverOnline = false;
    this._summaryRunId++;
    this._queueInitialStatus();
    this._attachFeedListeners();
    if (this._presenceIdentity) this._startPresenceTimer();
    const initial = this.refreshSummaryFeed('immediate');
    this._connectHubSocket();
    return initial;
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
    this._summaryDeferred = false;
    this._summaryController?.abort?.();
    this._summaryController = null;
    this._summaryInFlight = false;
    this._summaryPromise = null;
    this._closeHubSocket();
    this._stopPresenceTimer();
    this._detachFeedListeners();
    this._detachPresenceListeners();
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

  getOnlinePlayers() {
    return this.social.players.map((player) => ({ ...player }));
  }

  getActiveTables() {
    return this.social.tables.map((table) => ({
      ...table,
      seats: Array.isArray(table.seats)
        ? table.seats.map((seat) => (seat && typeof seat === 'object' ? { ...seat } : seat))
        : []
    }));
  }

  getSocialSnapshot() {
    return {
      players: this.getOnlinePlayers(),
      tables: this.getActiveTables()
    };
  }

  /* ------------------------------ Presence ------------------------------- */

  _isHidden() {
    return Boolean(
      typeof document !== 'undefined' &&
        document &&
        (document.visibilityState === 'hidden' || document.hidden === true)
    );
  }

  _startPresenceTimer() {
    if (this._presenceTimer) return;
    if (typeof setInterval !== 'function') return;
    if (!this._presenceIdentity) return;
    const timer = setInterval(() => {
      if (this._isHidden()) return;
      if (!this._presenceIdentity) return;
      this.sendPresenceHeartbeat('heartbeat');
    }, this.presenceIntervalMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
    this._presenceTimer = timer;
  }

  _stopPresenceTimer() {
    if (this._presenceTimer) {
      clearInterval(this._presenceTimer);
      this._presenceTimer = null;
    }
  }

  setPresenceIdentity(identity = {}) {
    const source = identity && typeof identity === 'object' ? identity : {};
    const playerId = serializePlayerId(source.playerId);
    if (!playerId) {
      this._presenceIdentity = null;
      this._stopPresenceTimer();
      this._detachPresenceListeners();
      return false;
    }
    const nickname =
      typeof source.nickname === 'string' && source.nickname.trim()
        ? source.nickname.trim()
        : 'Player';
    const next = { playerId, nickname };
    if (source.avatarRecipe !== undefined && source.avatarRecipe !== null) {
      next.avatarRecipe = source.avatarRecipe;
    }
    this._presenceIdentity = next;
    this._attachPresenceListeners();
    this._startPresenceTimer();
    this.sendPresenceHeartbeat('identity');
    return true;
  }

  sendPresenceHeartbeat(reason = 'manual') {
    void reason;
    if (!this._presenceIdentity || typeof fetch !== 'function') {
      return Promise.resolve(false);
    }
    const context = this._presenceContext();
    const body = {
      playerId: this._presenceIdentity.playerId,
      nickname: this._presenceIdentity.nickname,
      view: context.view,
      game: context.game,
      tableId: context.tableId
    };
    if (this._presenceIdentity.avatarRecipe !== undefined) {
      body.avatarRecipe = this._presenceIdentity.avatarRecipe;
    }
    let json;
    try {
      json = JSON.stringify(body);
    } catch {
      return Promise.resolve(false);
    }
    try {
      return fetch(presenceEndpoint(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: json,
        keepalive: true
      })
        .then(async (response) => {
          if (response && typeof response.json === 'function') {
            try {
              const data = await response.json();
              if (data && Array.isArray(data.players)) {
                this.social = { ...this.social, presence: data.players };
              }
            } catch {
              // Presence snapshot piggyback is optional.
            }
          }
          return true;
        })
        .catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  _presenceContext() {
    let routeContext = null;
    try {
      if (
        typeof window !== 'undefined' &&
        window.lodaliteIndex &&
        typeof window.lodaliteIndex.getContext === 'function'
      ) {
        routeContext = window.lodaliteIndex.getContext();
      }
    } catch {
      routeContext = null;
    }
    if (
      routeContext &&
      typeof routeContext === 'object' &&
      ['home', 'lobby', 'table'].includes(routeContext.view)
    ) {
      const view = routeContext.view;
      return {
        view,
        game: view === 'home' ? null : typeof routeContext.game === 'string' ? routeContext.game : null,
        tableId:
          view === 'table' && typeof routeContext.tableId === 'string'
            ? routeContext.tableId
            : null
      };
    }
    const view = ['home', 'lobby', 'table'].includes(this.activeView)
      ? this.activeView
      : 'home';
    return {
      view,
      game: view === 'home' ? null : typeof this.activeGame === 'string' ? this.activeGame : null,
      tableId:
        view === 'table' && this.table && typeof this.table.tableId === 'string'
          ? this.table.tableId
          : null
    };
  }

  _leavePresence() {
    if (!this._presenceIdentity) return false;
    let json;
    try {
      json = JSON.stringify({
        playerId: this._presenceIdentity.playerId,
        nickname: this._presenceIdentity.nickname,
        leave: true
      });
    } catch {
      return false;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && typeof nav.sendBeacon === 'function') {
      try {
        const body =
          typeof Blob === 'function' ? new Blob([json], { type: 'application/json' }) : json;
        if (nav.sendBeacon(presenceEndpoint(), body)) return true;
      } catch {
        // fall through to keepalive fetch
      }
    }
    if (typeof fetch === 'function') {
      try {
        fetch(presenceEndpoint(), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: json,
          keepalive: true
        }).catch(() => {});
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  _attachPresenceListeners() {
    if (this._presenceListeners) return;
    const listeners = {};
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onRoute = () => this.sendPresenceHeartbeat('route');
      const onPageHide = () => this._leavePresence();
      const onPageShow = (event) => {
        if (event && event.persisted) this.sendPresenceHeartbeat('pageshow');
      };
      window.addEventListener('lodalite:route', onRoute);
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('pageshow', onPageShow);
      listeners.window = { onRoute, onPageHide, onPageShow };
    }
    this._presenceListeners = listeners;
  }

  _detachPresenceListeners() {
    const listeners = this._presenceListeners;
    this._presenceListeners = null;
    if (!listeners) return;
    try {
      if (listeners.window && typeof window !== 'undefined') {
        window.removeEventListener?.('lodalite:route', listeners.window.onRoute);
        window.removeEventListener?.('pagehide', listeners.window.onPageHide);
        window.removeEventListener?.('pageshow', listeners.window.onPageShow);
      }
    } catch {
      // ignore cleanup failures
    }
  }

  _queueInitialStatus() {
    this._setSummaryFeedStatus('connecting');
  }

  _attachFeedListeners() {
    if (this._feedListeners) return;
    const listeners = {};
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVisibility = () => {
        if (this._isHidden()) {
          if (this._summaryTimer) {
            clearTimeout(this._summaryTimer);
            this._summaryTimer = null;
          }
          this._summaryDeferred = true;
          this._stopPresenceTimer();
          return;
        }
        this._summaryDeferred = false;
        if (this._presenceIdentity) {
          this._startPresenceTimer();
          this.sendPresenceHeartbeat('visibility');
        }
        if (!this._hubConnected) this.refreshSummaryFeed('visibility');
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
    if (this._summaryTimer) {
      clearTimeout(this._summaryTimer);
      this._summaryTimer = null;
    }
    if (this._hubConnected) return;
    if (this._isHidden()) {
      this._summaryDeferred = true;
      return;
    }
    const timer = setTimeout(() => {
      this._summaryTimer = null;
      if (!this._summaryStarted) return;
      if (this._hubConnected || this._isHidden()) return;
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

  _applySummary(game, summary) {
    const entry = this.observers.get(game);
    if (!entry || !summary || typeof summary !== 'object') return;
    entry.summary = summary;
    try {
      this.onHubUpdate?.(game, summary);
    } catch {
      // A listener error must not break the feed.
    }
    this._dispatchWindowEvent('lodalite:summary', { game, summary });
  }

  _applySummaries(payload) {
    for (const [game, summary] of Object.entries(payload || {})) {
      if (!summary || typeof summary !== 'object') continue;
      this._applySummary(game, summary);
    }
  }

  _applySocialPayload(socialPayload) {
    const social = normalizeSocialPayload(socialPayload);
    const socialKey = JSON.stringify(social);
    const changed = socialKey !== this._socialKey;
    this.social = social;
    this.summaryMetrics.lastPlayers = social.players.length;
    this.summaryMetrics.lastTables = social.tables.length;
    if (changed) {
      this._socialKey = socialKey;
      this._dispatchWindowEvent('lodalite:social', this.getSocialSnapshot());
    }
  }

  _connectHubSocket() {
    if (this._hubSocket || !this._summaryStarted) return;
    if (typeof WebSocket !== 'function') return;
    try {
      this._hubSocket = new WireSocket('/ws/hub', {}, {
        autoReconnect: true,
        onOpen: () => {
          if (!this._hubSocket) return;
          this._hubConnected = true;
          this._hubEverConnected = true;
          this._summaryDeferred = false;
          if (this._summaryTimer) {
            clearTimeout(this._summaryTimer);
            this._summaryTimer = null;
          }
          this._summaryEverOnline = true;
          this.summaryMetrics.lastSuccessAt = Date.now();
          this.summaryMetrics.consecutiveFailures = 0;
          this.summaryMetrics.lastError = null;
          this._setSummaryFeedStatus('online');
          if (this._presenceIdentity) {
            this._startPresenceTimer();
            this.sendPresenceHeartbeat('hub-open');
          }
        },
        onClose: (event, wasManual) => {
          if (wasManual) return;
          const wasConnected = this._hubConnected;
          this._hubConnected = false;
          if (!this._summaryStarted) return;
          if (wasConnected) {
            this._setSummaryFeedStatus(this._summaryEverOnline ? 'reconnecting' : 'offline');
            if (!this._summaryInFlight) this._scheduleSummaryDelay(0);
          }
        },
        onError: () => {},
        onMessage: (msg) => this._handleHubMessage(msg)
      });
    } catch {
      this._hubSocket = null;
    }
  }

  _closeHubSocket() {
    const socket = this._hubSocket;
    this._hubSocket = null;
    this._hubConnected = false;
    this._hubEverConnected = false;
    try {
      socket?.close();
    } catch {
      // ignore
    }
  }

  _handleHubMessage(msg) {
    if (!this._summaryStarted || !msg || typeof msg !== 'object') return;
    if (msg.type === 'snapshot') {
      const payload = msg.summaries;
      if (!payload || typeof payload !== 'object') return;
      const finishedAt = Date.now();
      this.summaryMetrics.successes++;
      this.summaryMetrics.consecutiveFailures = 0;
      this.summaryMetrics.lastSuccessAt = finishedAt;
      this.summaryMetrics.lastError = null;
      this.summaryMetrics.lastGames = Object.keys(payload).length;
      this._summaryEverOnline = true;
      this._setSummaryFeedStatus('online');
      this._applySummaries(payload);
      this._applySocialPayload({ players: msg.players, tables: msg.tables });
      return;
    }
    if (msg.type === 'summary') {
      if (typeof msg.game === 'string' && msg.summary && typeof msg.summary === 'object') {
        this._applySummary(msg.game, msg.summary);
      }
      return;
    }
    if (msg.type === 'social') {
      this._applySocialPayload({ players: msg.players, tables: msg.tables });
    }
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
    if (this._presenceIdentity) this.sendPresenceHeartbeat('poll');

    const promise = (async () => {
      let ok = false;
      let payload = null;
      let socialPayload = null;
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
        socialPayload = data;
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
        this._applySummaries(payload);
        this._applySocialPayload(socialPayload);
        this._scheduleSummaryAfterResult(true, 0, queued);
        return true;
      }

      const failures = ++this.summaryMetrics.consecutiveFailures;
      this.summaryMetrics.failures++;
      this.summaryMetrics.lastError =
        error && error.message ? error.message : String(error || 'Summary feed failed');
      if (!this._hubConnected) {
        this._setSummaryFeedStatus(this._summaryEverOnline ? 'reconnecting' : 'offline');
      }
      this._scheduleSummaryAfterResult(false, failures, queued && failures < 3);
      return false;
    })();

    this._summaryPromise = promise;
    promise.finally(() => {
      if (this._summaryPromise === promise) this._summaryPromise = null;
    });
    return promise;
  }

  _dispatchWindowEvent(type, detail) {
    const target = typeof window !== 'undefined' ? window : globalThis;
    if (!target || typeof target.dispatchEvent !== 'function') return;
    const EventCtor = target.CustomEvent || globalThis.CustomEvent;
    let event = null;
    if (typeof EventCtor === 'function') {
      try {
        event = new EventCtor(type, { detail });
      } catch {
        event = null;
      }
    }
    if (!event) event = { type, detail };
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

  connectLobby({ game, session, name, avatar, playerId, pid, handlers = {} }) {
    if (this.lobby) this._closeLobbySocket();
    const avatarParam = serializeAvatar(avatar);
    const playerIdParam = serializePlayerId(playerId) || serializePlayerId(pid);
    const entry = {
      game,
      session,
      name,
      avatar: avatarParam,
      playerId: playerIdParam,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.lobby = entry;
    const params = { game, session, name };
    if (avatarParam) params.avatar = avatarParam;
    if (playerIdParam) params.playerId = playerIdParam;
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
      playerId: entry.playerId,
      handlers: entry.handlers
    };
    this._closeLobbySocket();
    this.connectLobby(params);
  }

  /* ------------------------------ Table socket --------------------------- */

  connectTable({ game, tableId, mode = 'visitor', session, name, avatar, playerId, pid, handlers = {} }) {
    if (this.table) this._closeTableSocket();
    const avatarParam = serializeAvatar(avatar);
    const playerIdParam = serializePlayerId(playerId) || serializePlayerId(pid);
    const entry = {
      game,
      tableId,
      mode,
      session,
      name,
      avatar: avatarParam,
      playerId: playerIdParam,
      handlers,
      status: 'connecting',
      socket: null
    };
    this.table = entry;
    const params = { game, table: tableId, session, name, mode };
    if (avatarParam) params.avatar = avatarParam;
    if (playerIdParam) params.playerId = playerIdParam;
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
      playerId: entry.playerId,
      handlers: entry.handlers
    };
    this._closeTableSocket();
    this.connectTable(params);
  }

  /* ----------------------------- Active status --------------------------- */

  setActiveView(view, game = null) {
    this.activeView = view;
    this.activeGame = game;
    if (this._presenceIdentity) this.sendPresenceHeartbeat('view');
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
