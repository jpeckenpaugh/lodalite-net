// Spades artwork — Lodalite dark/teal/gold palette with a faceted spade gem
// and a small gold bid badge. Inline SVG only; no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sp-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#175062"/>
      <stop offset="0.55" stop-color="#0b1a35"/>
      <stop offset="1" stop-color="#060b1a"/>
    </linearGradient>
    <linearGradient id="sp-art-card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1d7a70"/>
      <stop offset="1" stop-color="#0a2b34"/>
    </linearGradient>
    <radialGradient id="sp-art-gem" cx="34%" cy="24%" r="82%">
      <stop offset="0" stop-color="#c8fff6"/>
      <stop offset="0.34" stop-color="#5eead4"/>
      <stop offset="0.72" stop-color="#1f8f8d"/>
      <stop offset="1" stop-color="#0c3b49"/>
    </radialGradient>
    <linearGradient id="sp-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#a56f17"/>
    </linearGradient>
    <filter id="sp-art-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#020611" flood-opacity="0.6"/>
    </filter>
    <clipPath id="sp-art-clip"><rect x="8" y="8" width="80" height="80" rx="15"/></clipPath>
  </defs>

  <rect x="8" y="8" width="80" height="80" rx="15" fill="url(#sp-art-bg)"/>
  <g clip-path="url(#sp-art-clip)">
    <circle cx="24" cy="20" r="22" fill="rgba(94,234,212,0.16)"/>
    <circle cx="78" cy="80" r="24" fill="rgba(246,196,83,0.12)"/>
    <path d="M8 58 L88 32" stroke="rgba(94,234,212,0.14)" stroke-width="1.4"/>
    <path d="M8 68 L88 42" stroke="rgba(246,196,83,0.1)" stroke-width="1.2"/>

    <!-- Card behind -->
    <g transform="rotate(10 62 56)" filter="url(#sp-art-shadow)">
      <rect x="48" y="26" width="30" height="44" rx="5" fill="url(#sp-art-card)" stroke="rgba(246,196,83,0.55)" stroke-width="1.2"/>
      <rect x="51" y="29" width="24" height="38" rx="3" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="0.8"/>
    </g>

    <!-- Front card -->
    <g transform="rotate(-9 44 52)" filter="url(#sp-art-shadow)">
      <rect x="24" y="20" width="38" height="56" rx="6" fill="#fbf4e4" stroke="#f6c453" stroke-width="1.3"/>
      <rect x="26.8" y="22.8" width="32.4" height="50.4" rx="4" fill="none" stroke="rgba(165,111,23,0.32)" stroke-width="0.8"/>
    </g>

    <!-- Faceted teal spade gem -->
    <g transform="rotate(-9 43 46)">
      <path d="M43 62 C35.6 53.4 28.6 46.6 28.6 39.4 C28.6 34.2 32.7 30.5 37.6 30.5 C40.4 30.5 42.4 31.9 43.6 34.1 C44.8 31.9 46.8 30.5 49.6 30.5 C54.5 30.5 58.6 34.2 58.6 39.4 C58.6 46.6 51.6 53.4 43 62 Z" fill="url(#sp-art-gem)" stroke="rgba(9,45,60,0.55)" stroke-width="1"/>
      <path d="M43.6 34.1 L43 62 L35.4 47.2 L43.6 34.1 Z" fill="rgba(255,255,255,0.18)"/>
      <path d="M43 33.2 L43 63.5" stroke="rgba(9,45,60,0.35)" stroke-width="0.8"/>
      <path d="M43 62 C41.4 65 42 67.4 45 68.2 L41 70.4 L45.4 70.4 L41 72.4 L45 68.2" fill="none" stroke="#f6c453" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="M34 38 C35.4 35.8 37.4 34.9 39.4 35.3" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.8" stroke-linecap="round"/>
    </g>

    <!-- Gold mini spade + sparkles -->
    <path d="M17 21 C14.6 18.8 13 17.2 13 15.4 C13 14 14.1 13 15.4 13 C16.2 13 16.8 13.5 17.1 14.2 C17.4 13.5 18 13 18.8 13 C20.1 13 21.2 14 21.2 15.4 C21.2 17.2 19.6 18.8 17 21 Z" fill="url(#sp-art-gold)"/>
    <path d="M78 20 L79.3 23.4 L82.7 24.7 L79.3 26 L78 29.4 L76.7 26 L73.3 24.7 L76.7 23.4 Z" fill="#ffe9a8" opacity="0.9"/>
    <path d="M78 66 L78.8 68.2 L81 69 L78.8 69.8 L78 72 L77.2 69.8 L75 69 L77.2 68.2 Z" fill="#5eead4" opacity="0.8"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="15" fill="none" stroke="rgba(246,196,83,0.55)" stroke-width="1.8"/>
  <path d="M20 15.5h48" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sp-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6157"/>
      <stop offset="0.6" stop-color="#0c1b36"/>
      <stop offset="1" stop-color="#070d1e"/>
    </linearGradient>
    <radialGradient id="sp-mini-gem" cx="34%" cy="24%" r="82%">
      <stop offset="0" stop-color="#c8fff6"/>
      <stop offset="0.36" stop-color="#5eead4"/>
      <stop offset="0.74" stop-color="#1f8f8d"/>
      <stop offset="1" stop-color="#0c3b49"/>
    </radialGradient>
    <clipPath id="sp-mini-clip"><rect x="6" y="6" width="52" height="52" rx="11"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="11" fill="url(#sp-mini-bg)"/>
  <g clip-path="url(#sp-mini-clip)">
    <circle cx="16" cy="14" r="16" fill="rgba(94,234,212,0.18)"/>
    <circle cx="52" cy="52" r="16" fill="rgba(246,196,83,0.14)"/>
    <rect x="19" y="11" width="26" height="40" rx="5" fill="#fbf4e4" stroke="#f6c453" stroke-width="1.1" transform="rotate(-7 32 32)"/>
    <g transform="rotate(-7 32 32)">
      <path d="M32 48 C26.4 41.4 21.6 36.6 21.6 31.4 C21.6 27.6 24.5 24.9 28 24.9 C30 24.9 31.4 25.9 32.3 27.5 C33.2 25.9 34.6 24.9 36.6 24.9 C40.1 24.9 43 27.6 43 31.4 C43 36.6 38.2 41.4 32.6 48 Z" fill="url(#sp-mini-gem)" stroke="rgba(9,45,60,0.5)" stroke-width="0.8"/>
      <path d="M32.3 27.5 L32 48 L26.8 37.2 Z" fill="rgba(255,255,255,0.2)"/>
      <path d="M32.4 47.5 C31.2 49.8 31.6 51.2 33.8 51.8 L31 53.4 L34.4 53.4 L31 55 L33.8 51.8" fill="none" stroke="#f6c453" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="M25.2 30 C26.2 28.4 27.6 27.8 29 28.1" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <path d="M50.5 13 L51.6 15.9 L54.5 17 L51.6 18.1 L50.5 21 L49.4 18.1 L46.5 17 L49.4 15.9 Z" fill="#ffe9a8" opacity="0.9"/>
    <path d="M13 45 L14 47.5 L16.5 48.5 L14 49.5 L13 52 L12 49.5 L9.5 48.5 L12 47.5 Z" fill="#5eead4" opacity="0.8"/>
  </g>
  <rect x="6" y="6" width="52" height="52" rx="11" fill="none" stroke="rgba(246,196,83,0.55)" stroke-width="1.8"/>
</svg>`;
