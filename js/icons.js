// Shared inline SVG icons (no external assets).
const svg = (body, viewBox = '0 0 24 24') =>
  `<svg class="icon-svg" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  gem: svg(
    `<defs><linearGradient id="ig-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3d6"/><stop offset=".45" stop-color="#ffbe63"/><stop offset="1" stop-color="#e57a2e"/></linearGradient><linearGradient id="ig-b" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ef5e3"/><stop offset="1" stop-color="#2b9c9a"/></linearGradient></defs><path d="M16 2.5 27 11l-4.2 14.5L16 29.5 9.2 25.5 5 11z" fill="url(#ig-a)"/><path d="M16 2.5 27 11l-11 4z" fill="url(#ig-b)" opacity=".88"/><path d="M27 11 23 25.5 16 29.5 16 15z" fill="#c9611f" opacity=".5"/><path d="M16 2.5 5 11l11 4z" fill="#fff" opacity=".28"/><path d="M5 11h22M16 2.5 11 15l5 14.5L21 15z" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".6"/>`,
    '0 0 32 32'
  ),
  users: svg(
    `<path d="M16 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 20.5c.7-3.2 3.6-5 7-5s6.3 1.8 7 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`
  ),
  settings: svg(
    `<circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`
  ),
  fullscreen: svg(
    `<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  fullscreenExit: svg(
    `<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  share: svg(
    `<circle cx="18" cy="5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="19" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8.3 10.8 7.4-4.4M8.3 13.2l7.4 4.4" fill="none" stroke="currentColor" stroke-width="1.8"/>`
  ),
  leave: svg(
    `<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  close: svg(
    `<path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
  ),
  plus: svg(
    `<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>`
  ),
  invite: svg(
    `<circle cx="9" cy="8" r="3.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 20c.5-3.3 2.9-5.2 6-5.2 1.2 0 2.3.3 3.2.8M17 11v6M14 14h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`
  ),
  eye: svg(
    `<path d="M2.5 12s3.4-5.5 9.5-5.5S21.5 12 21.5 12s-3.4 5.5-9.5 5.5S2.5 12 2.5 12Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/>`
  ),
  chevronDown: svg(
    `<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  chevronLeft: svg(
    `<path d="m14 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  chevronRight: svg(
    `<path d="m10 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  copy: svg(
    `<rect x="8" y="8" width="11" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.8"/>`
  ),
  more: svg(
    `<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>`
  )
};

export function icon(name) {
  return ICONS[name] || '';
}
