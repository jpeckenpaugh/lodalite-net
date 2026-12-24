// Identity UI helpers shared by the HUD, views and overlays.
// Renders Voxel Art portraits for humans (local recipe for self, server relayed
// recipe for peers/spectators) and deterministic Voxel Bot portraits for AI
// opponents, with initials fallback. Also owns the avatar profile overlay.
import {
  AVATAR_OPTIONS,
  avatarForOpponent,
  accentForDifficulty,
  cloneRecipe,
  avatarHtml,
  hydrateAvatars,
  initialsFor,
  parseAvatarRecipe,
  randomizeRecipe,
  saveLocalRecipe,
  getLocalRecipe,
  isReducedMotion
} from './avatar.js';
import { AI_DIFFICULTY_LABELS, getOpponentById } from '../shared/opponents.js';
import { getCatalogEntry } from '../shared/catalog.js';
import { esc, escAttr } from './util.js';

export const AI_PLAY_STYLES = Object.freeze({
  easy: 'Relaxed play — forgiving openings and simple moves.',
  regular: 'Steady play — solid moves with the odd trap.',
  pro: 'Sharp play — punishes mistakes and plans ahead.'
});

export function aiPlayStyle(difficulty) {
  return AI_PLAY_STYLES[String(difficulty || '').toLowerCase()] || AI_PLAY_STYLES.regular;
}

export function isAiPerson(person) {
  if (!person || typeof person !== 'object') return false;
  if (person.isAI === true || person.isAi === true) return true;
  if (typeof person.sessionId === 'string' && person.sessionId.startsWith('ai:')) return true;
  return false;
}

export function aiOpponentId(person) {
  if (!person || typeof person !== 'object') return 'opponent';
  if (typeof person.opponentId === 'string' && person.opponentId) return person.opponentId;
  if (typeof person.sessionId === 'string' && person.sessionId.startsWith('ai:')) {
    return person.sessionId.slice(3) || 'opponent';
  }
  if (typeof person.id === 'string' && person.id) return person.id;
  return person.nickname || person.name || 'opponent';
}

export function aiPortraitMeta(gameId, opponent) {
  const id = aiOpponentId(opponent);
  const difficulty = String(opponent?.difficulty || 'regular').toLowerCase();
  const accent = accentForDifficulty(difficulty);
  const recipe = avatarForOpponent(gameId || opponent?.game || 'game', { id });
  const known = getOpponentById(id);
  return {
    id,
    name: opponent?.nickname || opponent?.name || known?.name || 'AI opponent',
    difficulty,
    label: AI_DIFFICULTY_LABELS[difficulty] || difficulty,
    accent,
    recipe,
    playStyle: aiPlayStyle(difficulty)
  };
}

// Resolve the recipe a person should render with:
// - AI seats: deterministic Voxel Bot (server-provided bot recipe honoured)
// - self: local recipe (kept fresh even if the lobby state lags a save)
// - peers/spectators: validated server-provided avatarRecipe
// - otherwise null -> initials fallback
export function recipeForPerson(person, options = {}) {
  if (!person || typeof person !== 'object') return null;
  const gameId = options.gameId || person.game || 'game';
  const self = options.self || null;
  const ai = options.isAI !== undefined ? options.isAI : isAiPerson(person);
  const provided = parseAvatarRecipe(person.avatarRecipe);

  if (ai) {
    if (provided && provided.style === 'voxel-bot') return provided;
    const id = aiOpponentId(person);
    return avatarForOpponent(gameId, { id });
  }

  const isSelf =
    options.isSelf !== undefined
      ? options.isSelf
      : Boolean(self && person.sessionId && person.sessionId === self.sessionId);
  if (isSelf) {
    if (self && parseAvatarRecipe(self.avatarRecipe)) return parseAvatarRecipe(self.avatarRecipe);
    try {
      return getLocalRecipe();
    } catch {
      return provided;
    }
  }
  return provided;
}

export function portraitAccentForPerson(person, options = {}) {
  if (options.accent) return options.accent;
  const ai = options.isAI !== undefined ? options.isAI : isAiPerson(person);
  if (ai) return accentForDifficulty(person?.difficulty);
  return '';
}

// Returns portrait markup for a wrapper element. Valid recipes emit an empty
// wrapper tagged with data-avatar-recipe which hydratePortraits() fills using
// js/avatar.js (with cached SVG frames + visible-only motion). Invalid/missing
// recipes fall back to initials immediately.
export function avatarPortraitHtml({
  recipe = null,
  name = 'Player',
  size = 36,
  className = '',
  state = 'idle',
  accent = '',
  decorative = true,
  title = ''
} = {}) {
  const safeSize = Math.max(16, Math.min(256, Math.round(Number(size) || 36)));
  const clean = parseAvatarRecipe(recipe);
  const safeName = String(name || 'Player');
  const classes = ['identity-portrait', className].filter(Boolean).join(' ');
  const styleParts = [`width:${safeSize}px`, `height:${safeSize}px`];
  if (accent) styleParts.push(`--portrait-accent:${accent}`, `--ai-accent:${accent}`, `--seat-accent:${accent}`);

  if (!clean) {
    const fallback = avatarHtml(null, {
      size: safeSize,
      name: safeName,
      alt: safeName,
      decorative,
      className: 'identity-fallback'
    });
    return `<span class="${escAttr(classes)} identity-portrait--fallback" data-avatar-fallback="true" data-initials="${escAttr(initialsFor(safeName))}" style="${escAttr(styleParts.join(';'))}">${fallback}</span>`;
  }

  const titleAttr = title ? ` title="${escAttr(title)}"` : '';
  return `<span class="${escAttr(classes)} identity-portrait--${escAttr(clean.style)}" style="${escAttr(styleParts.join(';'))}" data-avatar-recipe="${escAttr(JSON.stringify(clean))}" data-avatar-size="${safeSize}" data-avatar-name="${escAttr(safeName)}" data-avatar-state="${escAttr(state || 'idle')}" data-avatar-accent="${escAttr(accent || '')}" data-avatar-decorative="${decorative ? 'true' : 'false'}"${titleAttr}></span>`;
}

export function portraitForPerson(person, options = {}) {
  const ai = options.isAI !== undefined ? options.isAI : isAiPerson(person);
  const recipe = recipeForPerson(person, { ...options, isAI: ai });
  const accent = portraitAccentForPerson(person, { accent: options.accent, isAI: ai });
  const name = options.name || person?.nickname || person?.name || 'Player';
  return avatarPortraitHtml({
    recipe,
    name,
    size: options.size ?? 36,
    className: options.className || '',
    state: options.state || 'idle',
    accent,
    decorative: options.decorative !== false,
    title: options.title || ''
  });
}

export function aiPortraitHtml(gameId, opponent, options = {}) {
  const meta = aiPortraitMeta(gameId, opponent);
  return avatarPortraitHtml({
    recipe: meta.recipe,
    name: meta.name,
    size: options.size ?? 32,
    className: options.className || 'ai-avatar',
    state: options.state || 'idle',
    accent: meta.accent,
    decorative: options.decorative !== false,
    title: options.title || `${meta.name} · AI ${meta.label}`
  });
}

export function hydratePortraits(root = document) {
  if (!root) return 0;
  try {
    return hydrateAvatars(root);
  } catch {
    // Rendering failures must never break a view.
    return 0;
  }
}

export function serializeAvatarForWire(recipe) {
  const clean = parseAvatarRecipe(recipe) || recipe;
  if (!clean) return '';
  try {
    return JSON.stringify(clean);
  } catch {
    return '';
  }
}

/* ------------------------------ Profile overlay ------------------------- */

const VARIANT_FIELDS = [
  { key: 'top', label: 'Hair / top', noneLabel: 'None (bald)' },
  { key: 'outfit', label: 'Outfit', noneLabel: 'None (plain)' },
  { key: 'glasses', label: 'Glasses', noneLabel: 'None' },
  { key: 'beard', label: 'Beard', noneLabel: 'None' }
];

const COLOR_FIELDS = [
  { key: 'skin', label: 'Skin' },
  { key: 'hair', label: 'Hair' },
  { key: 'shirt', label: 'Shirt' },
  { key: 'pants', label: 'Pants' },
  { key: 'shoes', label: 'Shoes' }
];

function optionSelectHtml(field, current) {
  const value = current || 'random';
  const options = AVATAR_OPTIONS[field.key] || [];
  const labelFor = (option) =>
    option
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/^\w/, (c) => c.toUpperCase());
  return `
    <label class="avatar-field" for="avatar-field-${field.key}">
      <span class="avatar-field-label">${esc(field.label)}</span>
      <select id="avatar-field-${field.key}" class="avatar-select" data-avatar-field="${field.key}">
        <option value="random" ${value === 'random' ? 'selected' : ''}>Random</option>
        ${options
          .map((option) => `<option value="${escAttr(option)}" ${value === option ? 'selected' : ''}>${esc(labelFor(option))}</option>`)
          .join('')}
        <option value="none" ${value === 'none' ? 'selected' : ''}>${esc(field.noneLabel)}</option>
      </select>
    </label>`;
}

function colorFieldHtml(field, current) {
  const value = current || 'random';
  const colors = AVATAR_OPTIONS.colors[field.key] || [];
  const swatches = [
    `<button type="button" class="avatar-swatch avatar-swatch-random${value === 'random' ? ' is-selected' : ''}" data-avatar-color-key="${field.key}" data-avatar-color-value="random" aria-label="${escAttr(`${field.label}: random`)}" aria-pressed="${value === 'random' ? 'true' : 'false'}">A</button>`,
    ...colors.map((color) => {
      const selected = value.toLowerCase() === color.toLowerCase();
      return `<button type="button" class="avatar-swatch${selected ? ' is-selected' : ''}" style="--swatch:${escAttr(color)}" data-avatar-color-key="${field.key}" data-avatar-color-value="${escAttr(color)}" aria-label="${escAttr(`${field.label} ${color}`)}" aria-pressed="${selected ? 'true' : 'false'}"></button>`;
    })
  ].join('');
  return `
    <div class="avatar-color-field" role="group" aria-label="${escAttr(`${field.label} color`)}">
      <span class="avatar-field-label">${esc(field.label)}</span>
      <div class="avatar-swatches">${swatches}</div>
    </div>`;
}

function profileEditorHtml(draft, name) {
  const look = draft.look || {};
  const preview = avatarPortraitHtml({
    recipe: draft,
    name,
    size: 140,
    className: 'profile-preview-portrait',
    decorative: false
  });
  return `
    <div class="avatar-profile" data-profile-editor>
      <div class="avatar-profile-preview">
        <div class="avatar-profile-preview-frame" data-avatar-preview>${preview}</div>
        <p class="avatar-profile-caption">Live preview · Voxel Art</p>
        <p class="settings-note">Your portrait appears in the HUD, lobby, seats and results.</p>
      </div>
      <div class="avatar-profile-controls">
        <div class="avatar-profile-grid">
          ${VARIANT_FIELDS.map((field) => optionSelectHtml(field, look[field.key])).join('')}
        </div>
        <div class="avatar-profile-colors">
          ${COLOR_FIELDS.map((field) => colorFieldHtml(field, look[field.key])).join('')}
        </div>
        <div class="avatar-profile-actions">
          <button type="button" class="btn btn-secondary" data-avatar-randomize>${esc('Randomize')}</button>
        </div>
      </div>
      <div class="avatar-profile-footer">
        <div class="modal-actions avatar-profile-save">
          <button type="button" class="btn btn-secondary" data-avatar-cancel>Cancel</button>
          <button type="button" class="btn btn-primary" data-avatar-save>Save avatar</button>
        </div>
      </div>
    </div>`;
}

export function openProfileOverlay(ctx, options = {}) {
  if (!ctx?.ui?.openModal) return null;
  const identity = (() => {
    try {
      return ctx.getIdentity?.() || {};
    } catch {
      return {};
    }
  })();
  const name = identity.nickname || 'Player';
  let draft = cloneRecipe(getLocalRecipe());
  if (!draft || draft.style !== 'voxel-art') {
    draft = parseAvatarRecipe({ v: 1, style: 'voxel-art', seed: draft?.seed || name, look: {} });
  }
  let modal = null;

  const updatePreview = () => {
    const host = modal?.panel?.querySelector('[data-avatar-preview]');
    if (!host) return;
    host.innerHTML = avatarPortraitHtml({
      recipe: draft,
      name,
      size: 140,
      className: 'profile-preview-portrait',
      decorative: false
    });
    hydratePortraits(host);
  };

  const bindEditor = () => {
    const panel = modal?.panel;
    if (!panel) return;
    panel.querySelectorAll('[data-avatar-field]').forEach((select) => {
      select.addEventListener('change', () => {
        const key = select.getAttribute('data-avatar-field');
        if (!key) return;
        draft.look = { ...(draft.look || {}), [key]: select.value };
        updatePreview();
      });
    });
    panel.querySelectorAll('[data-avatar-color-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-avatar-color-key');
        const value = btn.getAttribute('data-avatar-color-value');
        if (!key || !value) return;
        draft.look = { ...(draft.look || {}), [key]: value };
        const group = btn.closest('.avatar-swatches');
        group?.querySelectorAll('[data-avatar-color-key]').forEach((other) => {
          const selected = other === btn;
          other.classList.toggle('is-selected', selected);
          other.setAttribute('aria-pressed', selected ? 'true' : 'false');
        });
        updatePreview();
      });
    });
    panel.querySelector('[data-avatar-randomize]')?.addEventListener('click', () => {
      draft = randomizeRecipe(draft);
      renderEditor();
      modal?.panel?.querySelector('[data-avatar-randomize]')?.focus({ preventScroll: true });
    });
    panel.querySelector('[data-avatar-cancel]')?.addEventListener('click', () => {
      modal?.close();
    });
    panel.querySelector('[data-avatar-save]')?.addEventListener('click', () => {
      const saved = saveLocalRecipe(draft);
      if (!saved) {
        ctx.ui.toast('Could not save that avatar.', { tone: 'error' });
        return;
      }
      draft = saved;
      modal?.close();
      try {
        options.onSaved?.(saved);
      } catch {
        // callbacks must not break saving
      }
    });
  };

  const renderEditor = () => {
    if (!modal?.isOpen()) return;
    modal.setBody(profileEditorHtml(draft, name));
    bindEditor();
    hydratePortraits(modal.panel);
  };

  modal = ctx.ui.openModal({
    title: 'Edit avatar',
    ariaLabel: 'Edit avatar',
    className: 'avatar-profile-modal',
    dismissible: true,
    backdropClose: true,
    body: profileEditorHtml(draft, name),
    onClose: () => {
      try {
        options.onCancel?.();
      } catch {
        // ignore
      }
    }
  });
  if (!modal) return null;
  bindEditor();
  hydratePortraits(modal.panel);
  return modal;
}

/* --------------------------------- Rules -------------------------------- */

let rulesModulePromise = null;

function fallbackRulesModal(ctx, gameId) {
  const entry = getCatalogEntry(gameId);
  const name = entry?.name || gameId || 'Game';
  ctx.ui?.openModal?.({
    title: `${name} · Rules`,
    className: 'rules-modal',
    body: `
      <div class="rules-body">
        <p class="rules-detail">${esc(entry?.tagline || `Play ${name} with friends or AI.`)}</p>
        <p class="settings-note">Full rules and controls will appear here when the guide is available.</p>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-overlay-close>Close</button>
        </div>
      </div>`
  });
}

export async function openRulesFor(ctx, gameId) {
  try {
    rulesModulePromise = rulesModulePromise || import('./rules.js');
    const mod = await rulesModulePromise;
    if (typeof mod?.openRules === 'function') {
      mod.openRules(ctx, gameId);
      return;
    }
  } catch {
    rulesModulePromise = null;
  }
  fallbackRulesModal(ctx, gameId);
}

export { isReducedMotion };
