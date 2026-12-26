// Thin JSON WebSocket client for Wire (lobby/table endpoints).
import { WIRE_URL } from './config.js';

export class WireSocket {
  constructor(path, params = {}, handlers = {}) {
    this.path = path;
    this.params = params;
    this.handlers = handlers;
    this.ws = null;
    this.closedByUs = false;
    this.retryTimer = null;
    this.retryDelay = 800;
    this.connected = false;
    this._connect();
  }

  _url() {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(this.params)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    return `${WIRE_URL}${this.path}?${qs.toString()}`;
  }

  _connect() {
    if (this.closedByUs) return;
    let ws;
    try {
      ws = new WebSocket(this._url());
    } catch (err) {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.addEventListener('open', () => {
      this.connected = true;
      this.retryDelay = 800;
      this.handlers.onOpen?.();
    });
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg && typeof msg.type === 'string') this.handlers.onMessage?.(msg);
    });
    ws.addEventListener('error', () => {
      this.handlers.onError?.();
    });
    ws.addEventListener('close', (event) => {
      this.connected = false;
      const wasManual = this.closedByUs;
      this.handlers.onClose?.(event, wasManual);
      if (!wasManual && this.handlers.autoReconnect !== false) this._scheduleReconnect();
    });
  }

  _scheduleReconnect() {
    if (this.closedByUs || this.retryTimer) return;
    const delay = this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 1.7, 6000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this._connect();
    }, delay);
    if (this.retryTimer && typeof this.retryTimer.unref === 'function') this.retryTimer.unref();
  }

  send(message) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  close() {
    this.closedByUs = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}
