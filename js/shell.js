// Persistent application HUD: identity popover, settings drawer, fullscreen,
// connection indicator, context title, and contextual bottom action bar.
import { icon } from './icons.js';
import { getSettings, setSetting } from './settings.js';
import {
  SOUND_CHANGE_EVENT,
  isSoundEnabled,
  playSound,
  setSoundEnabled,
  toggleSound,
  unlockAudio
} from './sound.js';
import { esc, escAttr } from './util.js';
import {
  avatarPortraitHtml,
  hydratePortraits,
  openProfileOverlay
} from './avatar-ui.js';
import { CREDITS } from './credits.js';

const CONNECTION_LABELS = {
  online: 'Live',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
  offline: 'Offline'
};

export class Shell {
  constructor(ctx) {
    this.ctx = ctx;
    this.identityBtn = document.getElementById('identity-btn');
    this.identityName = document.getElementById('identity-name');
    this.identityInitial = document.getElementById('identity-initial');
    this.contextTitle = document.getElementById('context-title');
    this.connIndicator = document.getElementById('conn-indicator');
    this.connLabel = this.connIndicator?.querySelector('.conn-label');
    this.soundBtn = document.getElementById('sound-btn');
    this.fullscreenBtn = document.getElementById('fullscreen-btn');
    this.settingsBtn = document.getElementById('settings-btn');
    this.brandBtn = document.getElementById('brand-btn');
    this.actionBar = document.getElementById('action-bar');
    this.actionLeft = document.getElementById('action-left');
    this.actionCenter = document.getElementById('action-center');
    this.actionRight = document.getElementById('action-right');
    this.settingsDrawer = null;
    this.identityPopover = null;
  }

  init() {
    this.brandBtn?.addEventListener('click', () => {
      this.ctx.onBrandClick?.();
    });
    this.identityBtn?.addEventListener('click', () => this.toggleIdentityPopover());
    this.settingsBtn?.addEventListener('click', () => this.openSettingsDrawer());
    this.fullscreenBtn?.addEventListener('click', () => this.toggleFullscreen());
    this.soundBtn?.addEventListener('click', () => {
      unlockAudio();
      const enabled = toggleSound();
      if (enabled) playSound('toggle');
      this.updateSoundUi();
      this.refreshSettingsDrawer();
    });

    const supported = this.fullscreenSupported();
    if (!supported && this.fullscreenBtn) this.fullscreenBtn.hidden = true;
    document.addEventListener('fullscreenchange', () => this.updateFullscreenUi());
    document.addEventListener('webkitfullscreenchange', () => this.updateFullscreenUi());
    window.addEventListener(SOUND_CHANGE_EVENT, () => {
      this.updateSoundUi();
      this.refreshSettingsDrawer();
    });
    this.updateFullscreenUi();
    this.updateSoundUi();
    this.setConnection('connecting');
  }

  updateSoundUi() {
    if (!this.soundBtn) return;
    const enabled = isSoundEnabled();
    this.soundBtn.innerHTML = icon('volume');
    this.soundBtn.classList.toggle('is-muted', !enabled);
    const label = enabled ? 'Mute sound' : 'Unmute sound';
    this.soundBtn.setAttribute('aria-label', label);
    this.soundBtn.title = label;
    this.soundBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  /* ------------------------------- Identity ------------------------------ */

  currentRecipe(recipe) {
    if (recipe) return recipe;
    try {
      return this.ctx.getIdentity?.()?.avatarRecipe || null;
    } catch {
      return null;
    }
  }

  setIdentity(name, recipe) {
    if (this.identityName) this.identityName.textContent = name;
    const resolvedRecipe = this.currentRecipe(recipe);
    if (this.identityInitial) {
      this.identityInitial.innerHTML = avatarPortraitHtml({
        recipe: resolvedRecipe,
        name: name || '?',
        size: 26,
        className: 'hud-portrait',
        decorative: true
      });
      hydratePortraits(this.identityInitial);
    }
    if (this.identityBtn) {
      this.identityBtn.setAttribute('aria-label', `Player: ${name}`);
      this.identityBtn.title = name;
    }
  }

  canChangeName() {
    return this.ctx.getRoute?.()?.view !== 'table';
  }

  identityPortrait(size = 52) {
    const name = this.ctx.getIdentityName?.() || 'Player';
    return avatarPortraitHtml({
      recipe: this.currentRecipe(),
      name,
      size,
      className: 'popover-portrait',
      decorative: true
    });
  }

  identityContent() {
    const name = this.ctx.getIdentityName?.() || '';
    const canChange = this.canChangeName();
    const wrap = document.createElement('div');
    wrap.className = 'popover-content identity-popover';
    wrap.innerHTML = `
      <div class="identity-popover-head">
        <span class="identity-popover-avatar">${this.identityPortrait(52)}</span>
        <div class="identity-popover-meta">
          <div class="popover-label">Player</div>
          <div class="identity-popover-name" data-popover-name>${esc(name)}</div>
        </div>
      </div>
      <button type="button" class="btn btn-secondary btn-small" data-edit-avatar>
        ${icon('edit')}<span>Edit avatar</span>
      </button>
      <button type="button" class="btn btn-secondary btn-small" data-new-name ${canChange ? '' : 'disabled'}>
        ${canChange ? 'New name' : 'Leave table to change'}
      </button>`;
    hydratePortraits(wrap);
    wrap.querySelector('[data-edit-avatar]')?.addEventListener('click', () => {
      this.identityPopover?.close();
      this.openAvatarEditor();
    });
    wrap.querySelector('[data-new-name]')?.addEventListener('click', () => {
      if (!this.canChangeName()) return;
      this.ctx.onNewName?.();
      if (this.identityPopover?.isOpen()) {
        const next = this.identityContent();
        this.identityPopover.panel.replaceChildren(next);
        next.querySelector('[data-new-name]')?.focus({ preventScroll: true });
      }
    });
    return wrap;
  }

  openAvatarEditor() {
    return openProfileOverlay(this.ctx, {
      onSaved: (saved) => {
        const name = this.ctx.getIdentityName?.() || 'Player';
        this.setIdentity(name, saved);
        if (this.identityPopover?.isOpen()) {
          const next = this.identityContent();
          this.identityPopover.panel.replaceChildren(next);
        }
        this.refreshSettingsDrawer();
      }
    });
  }

  toggleIdentityPopover() {
    if (this.identityPopover?.isOpen()) {
      this.identityPopover.close();
      return;
    }
    this.openIdentityPopover();
  }

  openIdentityPopover() {
    if (this.identityPopover?.isOpen()) return;
    this.identityBtn?.setAttribute('aria-expanded', 'true');
    this.identityPopover = this.ctx.ui.openPopover({
      anchor: this.identityBtn,
      content: this.identityContent(),
      ariaLabel: 'Player identity',
      align: 'end',
      onClose: () => {
        this.identityBtn?.setAttribute('aria-expanded', 'false');
        this.identityPopover = null;
      }
    });
  }

  /* ------------------------------- Settings ------------------------------ */

  fullscreenSupported() {
    const el = document.documentElement;
    return Boolean(
      (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (el.requestFullscreen || el.webkitRequestFullscreen)
    );
  }

  isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  async toggleFullscreen() {
    if (!this.fullscreenSupported()) return;
    try {
      if (this.isFullscreen()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else document.webkitExitFullscreen?.();
      } else {
        const el = document.documentElement;
        if (el.requestFullscreen) await el.requestFullscreen();
        else el.webkitRequestFullscreen?.();
      }
    } catch {
      this.ctx.ui.toast('Fullscreen unavailable.', { tone: 'error' });
    }
    this.updateFullscreenUi();
    this.refreshSettingsDrawer();
  }

  updateFullscreenUi() {
    const active = this.isFullscreen();
    if (this.fullscreenBtn) {
      this.fullscreenBtn.innerHTML = icon(active ? 'fullscreenExit' : 'fullscreen');
      const label = active ? 'Exit fullscreen' : 'Enter fullscreen';
      this.fullscreenBtn.setAttribute('aria-label', label);
      this.fullscreenBtn.title = label;
      this.fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  creditsMarkup() {
    const items = (CREDITS || []).map((credit) => {
      const links = Array.isArray(credit.links) && credit.links.length
        ? credit.links
        : [
            credit.homepage ? { label: credit.name, url: credit.homepage } : null,
            credit.licenseUrl ? { label: credit.licenseTitle || credit.license || 'License', url: credit.licenseUrl } : null
          ].filter(Boolean);
      return `
        <li class="credit-item" data-credit-id="${escAttr(credit.id || '')}">
          <div class="credit-head">
            <strong class="credit-name">${esc(credit.name || '')}</strong>
            <span class="credit-license">${esc(credit.licenseTitle || credit.license || '')}</span>
          </div>
          <div class="credit-meta">${esc(credit.author || '')}${credit.packageName ? ` · ${esc(credit.packageName)}${credit.packageVersion ? ` ${esc(credit.packageVersion)}` : ''}` : ''}</div>
          ${credit.usage ? `<div class="credit-usage">${esc(credit.usage)}</div>` : ''}
          <div class="credit-links">
            ${links
              .map(
                (link) =>
                  `<a href="${escAttr(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label || link.url)}</a>`
              )
              .join('')}
          </div>
        </li>`;
    }).join('');
    return `
      <div class="settings-section settings-credits-section">
        <div class="settings-label">Credits</div>
        <p class="settings-note">Local icons, illustrations and avatar styles bundled with Lodalite. Full attribution is recorded in <code>assets/ATTRIBUTION.md</code>.</p>
        <ul class="credits-list">${items}</ul>
      </div>`;
  }

  settingsMarkup() {
    const name = this.ctx.getIdentityName?.() || '';
    const canChange = this.canChangeName();
    const reduced = getSettings().reduceMotion;
    const soundOn = isSoundEnabled();
    const fs = this.fullscreenSupported();
    const fsActive = this.isFullscreen();
    const portrait = avatarPortraitHtml({
      recipe: this.currentRecipe(),
      name,
      size: 56,
      className: 'settings-portrait',
      decorative: true
    });
    return `
      <div class="settings-section settings-avatar-section">
        <div class="settings-label">Avatar</div>
        <div class="settings-avatar-row">
          <span class="settings-avatar-preview">${portrait}</span>
          <div class="settings-avatar-info">
            <strong class="settings-value">Voxel Art portrait</strong>
            <span class="settings-note">Shown across the HUD, lobby, seats and results.</span>
            <button type="button" class="btn btn-secondary btn-small" data-settings-edit-avatar>
              ${icon('edit')}<span>Edit avatar</span>
            </button>
          </div>
        </div>
      </div>
      <div class="settings-section">
        <div class="settings-label">Player name</div>
        <div class="settings-row">
          <strong class="settings-value">${esc(name)}</strong>
          <button type="button" class="btn btn-secondary btn-small" data-settings-new-name ${canChange ? '' : 'disabled'}>
            ${canChange ? 'New name' : 'In a table'}
          </button>
        </div>
        ${canChange ? '' : '<p class="settings-note">Leave the table to change your name.</p>'}
      </div>
      <div class="settings-section">
        <div class="settings-row">
          <div>
            <div class="settings-label">Reduce motion</div>
          </div>
          <button type="button" class="switch" role="switch" aria-checked="${reduced ? 'true' : 'false'}" aria-label="Reduce motion" data-settings-motion>
            <span class="switch-thumb"></span>
          </button>
        </div>
      </div>
      <div class="settings-section">
        <div class="settings-row">
          <div>
            <div class="settings-label">Sound</div>
          </div>
          <button type="button" class="switch" role="switch" aria-checked="${soundOn ? 'true' : 'false'}" aria-label="Sound" data-settings-sound>
            <span class="switch-thumb"></span>
          </button>
        </div>
      </div>
      ${
        fs
          ? `<div class="settings-section">
              <div class="settings-row">
                <div class="settings-label">Fullscreen</div>
                <button type="button" class="btn btn-secondary btn-small" data-settings-fullscreen>
                  ${fsActive ? 'Exit' : 'Enter'}
                </button>
              </div>
            </div>`
          : ''
      }
      ${this.creditsMarkup()}`;
  }

  openSettingsDrawer() {
    if (this.settingsDrawer?.isOpen()) return;
    const drawer = this.ctx.ui.openDrawer({
      side: 'right',
      title: 'Settings',
      body: this.settingsMarkup(),
      className: 'settings-drawer',
      onClose: () => {
        this.settingsDrawer = null;
      }
    });
    this.settingsDrawer = drawer;
    this.bindSettings(drawer.body);
    hydratePortraits(drawer.body);
  }

  refreshSettingsDrawer() {
    if (!this.settingsDrawer?.isOpen()) return;
    this.settingsDrawer.body.innerHTML = this.settingsMarkup();
    this.bindSettings(this.settingsDrawer.body);
    hydratePortraits(this.settingsDrawer.body);
  }

  bindSettings(body) {
    body.querySelector('[data-settings-edit-avatar]')?.addEventListener('click', () => {
      this.openAvatarEditor();
    });
    body.querySelector('[data-settings-new-name]')?.addEventListener('click', () => {
      if (!this.canChangeName()) return;
      this.ctx.onNewName?.();
      this.refreshSettingsDrawer();
    });
    body.querySelector('[data-settings-motion]')?.addEventListener('click', (event) => {
      const btn = event.currentTarget;
      const next = btn.getAttribute('aria-checked') !== 'true';
      setSetting('reduceMotion', next);
      this.refreshSettingsDrawer();
    });
    body.querySelector('[data-settings-sound]')?.addEventListener('click', (event) => {
      const btn = event.currentTarget;
      const next = btn.getAttribute('aria-checked') !== 'true';
      if (next) unlockAudio();
      const enabled = setSoundEnabled(next);
      if (enabled) playSound('toggle');
      this.updateSoundUi();
      this.refreshSettingsDrawer();
    });
    body.querySelector('[data-settings-fullscreen]')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });
  }

  /* ----------------------------- Connection ------------------------------ */

  setConnection(state) {
    const label = CONNECTION_LABELS[state] || CONNECTION_LABELS.offline;
    if (this.connIndicator) {
      this.connIndicator.dataset.state = state;
      this.connIndicator.title = `Connection: ${label}`;
      this.connIndicator.setAttribute('aria-label', `Connection: ${label}`);
    }
    if (this.connLabel) this.connLabel.textContent = label;
  }

  setContextTitle(text) {
    if (!this.contextTitle) return;
    this.contextTitle.textContent = text || '';
    this.contextTitle.hidden = !text;
  }

  /* ----------------------------- Action bar ------------------------------ */

  setActions(config) {
    if (!this.actionBar) return;
    const left = Array.isArray(config?.left) ? config.left : [];
    const center = Array.isArray(config?.center) ? config.center : [];
    const right = Array.isArray(config?.right) ? config.right : [];
    const all = [...left, ...center, ...right];
    this.actionBar.hidden = all.length === 0;
    if (!all.length) {
      this.actionLeft.replaceChildren();
      this.actionCenter.replaceChildren();
      this.actionRight.replaceChildren();
      return;
    }
    const renderInto = (container, actions) => {
      container.replaceChildren();
      for (const action of actions) {
        if (!action) continue;
        const btn = document.createElement(action.href ? 'a' : 'button');
        if (action.href) {
          btn.href = action.href;
        } else {
          btn.type = 'button';
        }
        btn.className = `action-btn action-btn-${action.variant || 'ghost'}${action.className ? ` ${action.className}` : ''}`;
        if (action.id) btn.dataset.action = action.id;
        btn.disabled = Boolean(action.disabled);
        if (action.disabled && action.href) {
          btn.setAttribute('aria-disabled', 'true');
          btn.removeAttribute('href');
        }
        if (action.icon) btn.classList.add('has-icon');
        if (action.title) {
          btn.title = action.title;
          btn.setAttribute('aria-label', action.title);
        } else if (action.icon && action.label) {
          btn.setAttribute('aria-label', action.label);
        }
        btn.innerHTML = `${action.icon ? `<span class="action-icon">${icon(action.icon)}</span>` : ''}<span class="action-label">${esc(action.label)}</span>${action.badge !== undefined && action.badge !== null ? `<span class="action-badge">${esc(action.badge)}</span>` : ''}`;
        if (!action.href) btn.addEventListener('click', () => action.onClick?.());
        container.appendChild(btn);
      }
    };
    renderInto(this.actionLeft, left);
    renderInto(this.actionCenter, center);
    renderInto(this.actionRight, right);
  }

  clearActions() {
    this.setActions(null);
  }
}
