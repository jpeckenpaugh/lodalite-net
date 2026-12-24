// Rules modal backed by the shared guide data. Safe when a guide is missing.
import { getGuide } from '../shared/guides/index.js';
import { getCatalogEntry } from '../shared/catalog.js';
import { esc } from './util.js';

function listHtml(items) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<ul class="rules-list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
}

function sectionHtml(id, heading, items) {
  const list = listHtml(items);
  if (!list) return '';
  return `
    <section class="rules-section" data-rules-section="${esc(id)}">
      <h3 class="rules-heading">${esc(heading)}</h3>
      ${list}
    </section>`;
}

export function rulesTitle(gameId) {
  const guide = getGuide(gameId);
  const entry = getCatalogEntry(gameId);
  const name = guide?.name || entry?.title || entry?.name || (gameId ? String(gameId) : 'Game');
  return `${name} — Rules`;
}

export function rulesBodyHtml(gameId) {
  const guide = getGuide(gameId);
  const entry = getCatalogEntry(gameId);
  if (!guide) {
    const name = entry?.title || entry?.name || (gameId ? String(gameId) : 'This game');
    const tagline = entry?.tagline ? `<p class="rules-fallback-note">${esc(entry.tagline)}</p>` : '';
    return `
      <div class="rules-content rules-fallback" data-rules-missing="${esc(String(gameId || ''))}">
        <p class="rules-summary">Rules for ${esc(name)} aren’t available yet.</p>
        ${tagline}
        <p class="rules-fallback-note">You can still open the lobby to start or join a table.</p>
      </div>`;
  }

  return `
    <div class="rules-content" data-rules-game="${esc(guide.id || gameId)}">
      ${guide.summary ? `<p class="rules-summary">${esc(guide.summary)}</p>` : ''}
      ${sectionHtml('rules', 'Rules', guide.rules)}
      ${sectionHtml('controls', 'Controls', guide.controls)}
      ${sectionHtml('advice', 'Advice', guide.advice)}
    </div>`;
}

function fallbackDomModal(title, body) {
  if (typeof document === 'undefined' || !document.body) return null;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = document.getElementById('overlay-root') || document.body;
  const wrapper = document.createElement('div');
  wrapper.className = 'overlay-layer layer-modal rules-fallback-layer';
  wrapper.innerHTML = `
    <div class="overlay-backdrop" data-rules-close></div>
    <section class="overlay-panel modal-panel rules-modal" role="dialog" aria-modal="true" tabindex="-1">
      <header class="overlay-head">
        <h2 class="overlay-title">${esc(title)}</h2>
        <button type="button" class="overlay-close" data-rules-close aria-label="Close">×</button>
      </header>
      <div class="overlay-body">${body}</div>
    </section>`;
  root.appendChild(wrapper);
  const panel = wrapper.querySelector('.rules-modal');
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrapper.remove();
    document.removeEventListener('keydown', onKeydown, true);
    if (opener?.isConnected) opener.focus?.({ preventScroll: true });
  };
  const onKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };
  document.addEventListener('keydown', onKeydown, true);
  wrapper.querySelectorAll('[data-rules-close]').forEach((el) => el.addEventListener('click', close));
  panel.focus({ preventScroll: true });
  return { panel, close, isOpen: () => !closed };
}

export function openRules(ctx, gameId) {
  const title = rulesTitle(gameId);
  const body = rulesBodyHtml(gameId);
  const ui = ctx?.ui;
  if (ui && typeof ui.openModal === 'function') {
    const modal = ui.openModal({
      title,
      body,
      className: 'rules-modal',
      ariaLabel: title
    });
    try {
      if (modal?.panel) modal.panel.dataset.rulesGame = String(gameId || '');
      if (modal?.body) modal.body.dataset.rulesGame = String(gameId || '');
    } catch {
      // Non-DOM test doubles may not expose writable datasets.
    }
    return modal;
  }
  return fallbackDomModal(title, body);
}

export default openRules;
