// Overlay, drawer, popover, context-menu, dialog, notification, and toast manager.
import { esc } from './util.js';
import { icon } from './icons.js';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function prefersReducedMotion() {
  try {
    return (
      document.documentElement.hasAttribute('data-reduce-motion') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

let seq = 0;

export class UI {
  constructor({ overlayRoot, notificationRoot, toastRoot }) {
    this.overlayRoot = overlayRoot;
    this.notificationRoot = notificationRoot;
    this.toastRoot = toastRoot;
    this.layers = [];
    this.notifications = new Map();
    this.statuses = new Map();
    this._boundKeydown = (e) => this._onKeydown(e);
    document.addEventListener('keydown', this._boundKeydown, true);
    window.addEventListener('resize', () => {
      this.closeKind('popover');
      this.closeKind('context');
    });
  }

  /* ------------------------------- Layers -------------------------------- */

  _createLayer({
    kind,
    className = '',
    dismissible = true,
    backdropClose = true,
    panelRole = 'dialog',
    ariaLabel = '',
    onClose = null
  }) {
    const id = `layer-${++seq}`;
    const openerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const wrapper = document.createElement('div');
    wrapper.className = `overlay-layer layer-${kind}`;
    wrapper.dataset.layerId = id;
    wrapper.dataset.kind = kind;

    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    wrapper.appendChild(backdrop);

    const panel = document.createElement('section');
    panel.className = `overlay-panel ${kind}-panel ${className}`.trim();
    panel.setAttribute('role', panelRole);
    panel.setAttribute('aria-modal', panelRole === 'dialog' || panelRole === 'alertdialog' ? 'true' : 'false');
    panel.setAttribute('tabindex', '-1');
    if (ariaLabel) panel.setAttribute('aria-label', ariaLabel);
    panel.id = id;
    wrapper.appendChild(panel);

    const layer = {
      id,
      kind,
      wrapper,
      backdrop,
      panel,
      dismissible,
      backdropClose,
      onClose,
      openerFocus,
      closed: false
    };

    backdrop.addEventListener('click', () => {
      if (!layer.closed && layer.backdropClose) this._closeLayer(layer, { reason: 'backdrop' });
    });

    this.overlayRoot.appendChild(wrapper);
    this.layers.push(layer);
    return layer;
  }

  _focusLayer(layer) {
    if (!layer) return;
    const target =
      layer.panel.querySelector('[data-autofocus]') ||
      layer.panel.querySelector(FOCUSABLE_SELECTOR) ||
      layer.panel;
    try {
      target.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  }

  _closeLayer(layer, { reason = 'programmatic', immediate = false } = {}) {
    if (!layer || layer.closed) return;
    layer.closed = true;
    const index = this.layers.indexOf(layer);
    if (index !== -1) this.layers.splice(index, 1);

    const finish = () => {
      layer.wrapper.remove();
      withdraw(layer);
    };
    const animate = !immediate && !prefersReducedMotion();
    if (animate) {
      layer.wrapper.classList.add('is-closing');
      window.setTimeout(finish, 150);
    } else {
      finish();
    }

    const top = this.layers[this.layers.length - 1];
    if (top) {
      this._focusLayer(top);
    } else if (layer.openerFocus && layer.openerFocus.isConnected) {
      try {
        layer.openerFocus.focus({ preventScroll: true });
      } catch {
        // ignore
      }
    }
    try {
      layer.onClose?.(reason);
    } catch {
      // ignore
    }
  }

  _onKeydown(event) {
    if (!this.layers.length) return;
    const top = this.layers[this.layers.length - 1];
    if (event.key === 'Escape') {
      if (top.dismissible) {
        event.preventDefault();
        event.stopPropagation();
        this._closeLayer(top, { reason: 'escape' });
      }
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...top.panel.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
    if (!focusables.length) {
      event.preventDefault();
      top.panel.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!top.panel.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  hasLayers(kind) {
    return this.layers.some((l) => l.kind === kind && !l.closed);
  }

  closeKind(kind) {
    for (const layer of [...this.layers]) {
      if (layer.kind === kind) this._closeLayer(layer, { immediate: true });
    }
  }

  closeAll() {
    for (const layer of [...this.layers]) {
      this._closeLayer(layer, { immediate: true });
    }
    this.statuses.clear();
    for (const handle of [...this.notifications.values()]) {
      handle.close({ silent: true });
    }
    this.notifications.clear();
  }

  /* ------------------------------- Modal --------------------------------- */

  openModal({
    title = '',
    body = '',
    className = '',
    layerClass = '',
    dismissible = true,
    backdropClose = true,
    onClose = null,
    ariaLabel = ''
  }) {
    const layer = this._createLayer({
      kind: 'modal',
      className,
      dismissible,
      backdropClose,
      panelRole: 'dialog',
      ariaLabel: ariaLabel || title,
      onClose
    });
    if (layerClass) {
      for (const cls of layerClass.split(/\s+/).filter(Boolean)) {
        layer.wrapper.classList.add(cls);
      }
    }
    const titleId = `${layer.id}-title`;
    layer.panel.innerHTML = `
      <header class="overlay-head">
        ${title ? `<h2 class="overlay-title" id="${titleId}">${esc(title)}</h2>` : '<span></span>'}
        ${dismissible ? `<button type="button" class="overlay-close" data-overlay-close aria-label="Close">${icon('close')}</button>` : ''}
      </header>
      <div class="overlay-body"></div>`;
    const bodyEl = layer.panel.querySelector('.overlay-body');
    bodyEl.innerHTML = body;
    if (title) layer.panel.setAttribute('aria-labelledby', titleId);
    layer.panel.querySelector('[data-overlay-close]')?.addEventListener('click', () => {
      this._closeLayer(layer, { reason: 'close-button' });
    });
    this._focusLayer(layer);

    return {
      layer,
      panel: layer.panel,
      body: bodyEl,
      setTitle(text) {
        const titleEl = layer.panel.querySelector('.overlay-title');
        if (titleEl) titleEl.textContent = text;
      },
      setBody(html) {
        bodyEl.innerHTML = html;
      },
      close: (opts) => this._closeLayer(layer, opts),
      isOpen: () => !layer.closed
    };
  }

  /* ------------------------------- Drawer -------------------------------- */

  openDrawer({ title = '', body = '', side = 'right', className = '', onClose = null }) {
    const layer = this._createLayer({
      kind: 'drawer',
      className: `drawer-${side} ${className}`.trim(),
      dismissible: true,
      backdropClose: true,
      panelRole: 'dialog',
      ariaLabel: title,
      onClose
    });
    const titleId = `${layer.id}-title`;
    layer.panel.innerHTML = `
      <header class="overlay-head">
        <h2 class="overlay-title" id="${titleId}">${esc(title)}</h2>
        <button type="button" class="overlay-close" data-overlay-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="overlay-body drawer-body"></div>`;
    const bodyEl = layer.panel.querySelector('.overlay-body');
    bodyEl.innerHTML = body;
    layer.panel.setAttribute('aria-labelledby', titleId);
    layer.panel.querySelector('[data-overlay-close]')?.addEventListener('click', () => {
      this._closeLayer(layer, { reason: 'close-button' });
    });
    requestAnimationFrame(() => layer.wrapper.classList.add('is-open'));
    this._focusLayer(layer);

    return {
      layer,
      panel: layer.panel,
      body: bodyEl,
      setTitle(text) {
        const titleEl = layer.panel.querySelector('.overlay-title');
        if (titleEl) titleEl.textContent = text;
      },
      setBody(html) {
        bodyEl.innerHTML = html;
      },
      close: (opts) => this._closeLayer(layer, opts),
      isOpen: () => !layer.closed
    };
  }

  /* ------------------------------ Popover -------------------------------- */

  openPopover({ anchor, content, className = '', ariaLabel = '', onClose = null, align = 'end' }) {
    this.closeKind('popover');
    this.closeKind('context');
    const layer = this._createLayer({
      kind: 'popover',
      className,
      dismissible: true,
      backdropClose: true,
      panelRole: 'dialog',
      ariaLabel,
      onClose
    });
    if (typeof content === 'string') layer.panel.innerHTML = content;
    else if (content instanceof Node) layer.panel.appendChild(content);

    this.overlayRoot.appendChild(layer.wrapper);
    const place = () => {
      const rect = anchor?.getBoundingClientRect?.();
      const margin = 8;
      const pw = layer.panel.offsetWidth || 240;
      const ph = layer.panel.offsetHeight || 120;
      let left = rect ? rect.left : margin;
      let top = rect ? rect.bottom + 6 : margin;
      if (align === 'end' && rect) left = rect.right - pw;
      if (align === 'start' && rect) left = rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
      if (top + ph > window.innerHeight - margin && rect) {
        top = Math.max(margin, rect.top - ph - 6);
      }
      layer.panel.style.left = `${Math.round(left)}px`;
      layer.panel.style.top = `${Math.round(top)}px`;
    };
    place();
    requestAnimationFrame(() => layer.wrapper.classList.add('is-open'));
    this._focusLayer(layer);
    anchor?.setAttribute?.('aria-expanded', 'true');
    if (layer.onClose !== undefined) {
      const wrapClose = layer.onClose;
      layer.onClose = (reason) => {
        anchor?.setAttribute?.('aria-expanded', 'false');
        wrapClose?.(reason);
      };
    }
    return {
      layer,
      panel: layer.panel,
      close: (opts) => this._closeLayer(layer, opts),
      reposition: place,
      isOpen: () => !layer.closed
    };
  }

  /* ---------------------------- Context menu ----------------------------- */

  openContextMenu({ anchor = null, x = null, y = null, items = [], ariaLabel = 'Player actions', onClose = null }) {
    this.closeKind('context');
    this.closeKind('popover');
    const layer = this._createLayer({
      kind: 'context',
      className: 'context-panel',
      dismissible: true,
      backdropClose: true,
      panelRole: 'menu',
      ariaLabel,
      onClose
    });

    const render = () => {
      layer.panel.innerHTML = items
        .map((item, index) => {
          if (item.separator) return '<div class="context-sep" role="separator"></div>';
          return `
            <button type="button" class="context-item${item.danger ? ' is-danger' : ''}" role="menuitem" data-context-index="${index}" ${item.disabled ? 'disabled' : ''}>
              ${item.icon ? `<span class="context-icon">${icon(item.icon)}</span>` : ''}
              <span>${esc(item.label)}</span>
            </button>`;
        })
        .join('');
      layer.panel.querySelectorAll('[data-context-index]').forEach((btn) => {
        btn.addEventListener('click', (event) => {
          event.stopPropagation();
          const item = items[Number(btn.dataset.contextIndex)];
          if (!item || item.disabled) return;
          this._closeLayer(layer, { reason: 'select' });
          item.onSelect?.();
        });
      });
    };
    render();

    const rect = anchor?.getBoundingClientRect?.() || null;
    const margin = 8;
    const px = x !== null && x !== undefined ? x : rect ? rect.left : margin;
    const py = y !== null && y !== undefined ? y : rect ? rect.bottom + 4 : margin;
    layer.panel.style.left = `${Math.max(margin, Math.min(px, window.innerWidth - 220))}px`;
    layer.panel.style.top = `${Math.max(margin, Math.min(py, window.innerHeight - 120))}px`;

    layer.panel.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const buttons = [...layer.panel.querySelectorAll('.context-item:not([disabled])')];
      if (!buttons.length) return;
      const current = buttons.indexOf(document.activeElement);
      const dir = event.key === 'ArrowDown' ? 1 : -1;
      const next = buttons[(current + dir + buttons.length) % buttons.length];
      next?.focus();
    });

    requestAnimationFrame(() => layer.wrapper.classList.add('is-open'));
    const first = layer.panel.querySelector('.context-item:not([disabled])');
    (first || layer.panel).focus({ preventScroll: true });
    anchor?.setAttribute?.('aria-expanded', 'true');
    const prevClose = layer.onClose;
    layer.onClose = (reason) => {
      anchor?.setAttribute?.('aria-expanded', 'false');
      prevClose?.(reason);
    };

    return {
      layer,
      panel: layer.panel,
      close: (opts) => this._closeLayer(layer, opts),
      isOpen: () => !layer.closed
    };
  }

  /* ------------------------------- Confirm ------------------------------- */

  confirm({ title = 'Leave table?', message = '', confirmLabel = 'Leave', cancelLabel = 'Stay', danger = true }) {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const modal = this.openModal({
        title,
        dismissible: true,
        backdropClose: true,
        className: 'confirm-modal',
        body: `
          <p class="modal-text">${esc(message)}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-confirm-cancel data-autofocus>${esc(cancelLabel)}</button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-ok>${esc(confirmLabel)}</button>
          </div>`,
        onClose: () => settle(false)
      });
      modal.panel.querySelector('[data-confirm-ok]').addEventListener('click', () => {
        settle(true);
        modal.close();
      });
      modal.panel.querySelector('[data-confirm-cancel]').addEventListener('click', () => {
        settle(false);
        modal.close();
      });
    });
  }

  /* ----------------------------- Notifications --------------------------- */

  notify({ id = null, tone = 'info', title = '', message = '', actions = [], dismissible = true, duration = 0, onDismiss = null }) {
    const key = id || `notification-${++seq}`;
    if (this.notifications.has(key)) {
      this.notifications.get(key).close({ silent: true });
    }
    const el = document.createElement('aside');
    el.className = `notification notification-${tone}`;
    el.dataset.notificationId = key;
    el.setAttribute('role', tone === 'urgent' ? 'alert' : 'status');
    this.notificationRoot.appendChild(el);

    let timer = null;
    const handle = {
      el,
      id: key,
      closed: false,
      close: ({ silent = false } = {}) => {
        if (handle.closed) return;
        handle.closed = true;
        if (timer) window.clearTimeout(timer);
        this.notifications.delete(key);
        const remove = () => el.remove();
        if (!prefersReducedMotion()) {
          el.classList.add('is-leaving');
          window.setTimeout(remove, 150);
        } else {
          remove();
        }
        if (!silent) onDismiss?.();
      },
      update: ({ tone: nextTone, title: nextTitle, message: nextMessage, actions: nextActions } = {}) => {
        if (nextTone) {
          el.className = `notification notification-${nextTone}`;
          el.setAttribute('role', nextTone === 'urgent' ? 'alert' : 'status');
        }
        if (nextTitle !== undefined) title = nextTitle;
        if (nextMessage !== undefined) message = nextMessage;
        if (nextActions !== undefined) actions = nextActions;
        render();
      }
    };

    const render = () => {
      el.innerHTML = `
        <div class="notification-main">
          ${title ? `<strong class="notification-title">${esc(title)}</strong>` : ''}
          ${message ? `<p class="notification-message">${esc(message)}</p>` : ''}
        </div>
        ${actions.length ? `<div class="notification-actions">${actions
          .map(
            (a, i) =>
              `<button type="button" class="btn btn-small ${a.variant === 'primary' ? 'btn-primary' : a.variant === 'danger' ? 'btn-danger' : 'btn-secondary'}" data-notification-action="${i}">${esc(a.label)}</button>`
          )
          .join('')}</div>` : ''}
        ${dismissible ? `<button type="button" class="notification-close" aria-label="Dismiss">${icon('close')}</button>` : ''}`;
      el.querySelectorAll('[data-notification-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = actions[Number(btn.dataset.notificationAction)];
          if (action && !action.disabled) action.onClick?.(handle);
        });
      });
      el.querySelector('.notification-close')?.addEventListener('click', () => handle.close());
    };
    render();
    this.notifications.set(key, handle);
    if (duration > 0) {
      timer = window.setTimeout(() => handle.close(), duration);
    }
    return handle;
  }

  closeNotification(idOrHandle) {
    const handle =
      typeof idOrHandle === 'string' ? this.notifications.get(idOrHandle) : idOrHandle;
    handle?.close?.({ silent: true });
  }

  /* --------------------------- Status overlay ---------------------------- */

  showStatus({ id = 'status', title = '', message = '', actions = [], dismissible = false }) {
    const existing = this.statuses.get(id);
    if (existing) existing.close({ immediate: true });
    const layer = this._createLayer({
      kind: 'status',
      className: 'status-panel',
      dismissible,
      backdropClose: false,
      panelRole: 'alertdialog',
      ariaLabel: title
    });
    layer.panel.innerHTML = `
      <div class="status-card">
        <div class="status-icon" aria-hidden="true">!</div>
        <h2 class="status-title">${esc(title)}</h2>
        ${message ? `<p class="status-message">${esc(message)}</p>` : ''}
        <div class="status-actions"></div>
      </div>`;
    const actionsEl = layer.panel.querySelector('.status-actions');
    const renderActions = (list) => {
      actionsEl.innerHTML = list
        .map(
          (a, i) =>
            `<button type="button" class="btn ${a.variant === 'primary' ? 'btn-primary' : 'btn-secondary'}" data-status-action="${i}" ${i === 0 ? 'data-autofocus' : ''}>${esc(a.label)}</button>`
        )
        .join('');
      actionsEl.querySelectorAll('[data-status-action]').forEach((btn) => {
        btn.addEventListener('click', () => list[Number(btn.dataset.statusAction)]?.onClick?.());
      });
    };
    renderActions(actions);
    this._focusLayer(layer);

    const handle = {
      id,
      layer,
      panel: layer.panel,
      update({ title: t, message: m, actions: a } = {}) {
        if (t !== undefined) layer.panel.querySelector('.status-title').textContent = t;
        if (m !== undefined) {
          let p = layer.panel.querySelector('.status-message');
          if (p) p.textContent = m;
          else {
            p = document.createElement('p');
            p.className = 'status-message';
            p.textContent = m;
            layer.panel.querySelector('.status-title').after(p);
          }
        }
        if (a !== undefined) renderActions(a);
      },
      close: ({ immediate = false } = {}) => {
        this.statuses.delete(id);
        this._closeLayer(layer, { immediate });
      }
    };
    this.statuses.set(id, handle);
    return handle;
  }

  hideStatus(id = 'status') {
    this.statuses.get(id)?.close();
  }

  /* -------------------------------- Toasts ------------------------------- */

  toast(message, { tone = 'info', timeout = 2600 } = {}) {
    if (!message) return;
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    el.textContent = String(message);
    this.toastRoot.appendChild(el);
    while (this.toastRoot.children.length > 3) {
      this.toastRoot.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => el.remove(), 150);
    }, timeout);
  }
}

function withdraw(layer) {
  // Placeholder for any future layer bookkeeping; kept explicit for clarity.
  return layer;
}
