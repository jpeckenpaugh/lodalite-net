// Hearts artwork — Lodalite dark/teal/gold palette with a ruby heart gem and
// fanned cards. Inline SVG only; no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ht-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#174f5e"/>
      <stop offset="0.55" stop-color="#0c1b36"/>
      <stop offset="1" stop-color="#070d1e"/>
    </linearGradient>
    <linearGradient id="ht-art-card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b6b62"/>
      <stop offset="1" stop-color="#0a2a33"/>
    </linearGradient>
    <linearGradient id="ht-art-ivory" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.6" stop-color="#f4e6c8"/>
      <stop offset="1" stop-color="#d8c199"/>
    </linearGradient>
    <radialGradient id="ht-art-heart" cx="32%" cy="26%" r="82%">
      <stop offset="0" stop-color="#ffb3bf"/>
      <stop offset="0.35" stop-color="#fb4d68"/>
      <stop offset="0.75" stop-color="#c81e42"/>
      <stop offset="1" stop-color="#7c0f28"/>
    </radialGradient>
    <radialGradient id="ht-art-gold" cx="35%" cy="30%" r="80%">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#a56f17"/>
    </radialGradient>
    <filter id="ht-art-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#020611" flood-opacity="0.55"/>
    </filter>
    <clipPath id="ht-art-clip"><rect x="8" y="8" width="80" height="80" rx="15"/></clipPath>
  </defs>

  <rect x="8" y="8" width="80" height="80" rx="15" fill="url(#ht-art-bg)"/>
  <g clip-path="url(#ht-art-clip)">
    <circle cx="24" cy="22" r="22" fill="rgba(94,234,212,0.16)"/>
    <circle cx="76" cy="78" r="24" fill="rgba(246,196,83,0.12)"/>
    <path d="M8 60 L88 34" stroke="rgba(94,234,212,0.14)" stroke-width="1.4"/>
    <path d="M8 70 L88 44" stroke="rgba(246,196,83,0.1)" stroke-width="1.2"/>

    <!-- Fanned card backs -->
    <g transform="rotate(-21 35 54)" filter="url(#ht-art-shadow)">
      <rect x="20" y="31" width="30" height="43" rx="5" fill="url(#ht-art-card)" stroke="rgba(246,196,83,0.6)" stroke-width="1.2"/>
      <rect x="23" y="34" width="24" height="37" rx="3" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="0.8"/>
      <path d="M35 55.5 C30.2 51.4 27.2 48.4 27.2 45.2 C27.2 42.7 29.2 40.8 31.6 40.8 C33.1 40.8 34.3 41.6 35 42.8 C35.7 41.6 36.9 40.8 38.4 40.8 C40.8 40.8 42.8 42.7 42.8 45.2 C42.8 48.4 39.8 51.4 35 55.5 Z" fill="rgba(246,196,83,0.55)"/>
    </g>
    <g transform="rotate(21 61 54)" filter="url(#ht-art-shadow)">
      <rect x="46" y="31" width="30" height="43" rx="5" fill="url(#ht-art-card)" stroke="rgba(246,196,83,0.6)" stroke-width="1.2"/>
      <rect x="49" y="34" width="24" height="37" rx="3" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="0.8"/>
      <path d="M61 55.5 C56.2 51.4 53.2 48.4 53.2 45.2 C53.2 42.7 55.2 40.8 57.6 40.8 C59.1 40.8 60.3 41.6 61 42.8 C61.7 41.6 62.9 40.8 64.4 40.8 C66.8 40.8 68.8 42.7 68.8 45.2 C68.8 48.4 65.8 51.4 61 55.5 Z" fill="rgba(246,196,83,0.55)"/>
    </g>

    <!-- Front ivory card with ruby heart -->
    <g filter="url(#ht-art-shadow)">
      <rect x="33" y="21" width="30" height="48" rx="5" fill="url(#ht-art-ivory)" stroke="#f6c453" stroke-width="1"/>
      <rect x="35.2" y="23.2" width="25.6" height="43.6" rx="3.4" fill="none" stroke="rgba(165,111,23,0.35)" stroke-width="0.7"/>
    </g>
    <path d="M48 61 C36.5 51.6 31 45.3 31 37.6 C31 31.9 35.4 27.8 40.7 27.8 C44.1 27.8 46.7 29.6 48 32.3 C49.3 29.6 51.9 27.8 55.3 27.8 C60.6 27.8 65 31.9 65 37.6 C65 45.3 59.5 51.6 48 61 Z" fill="url(#ht-art-heart)" stroke="rgba(124,15,40,0.55)" stroke-width="0.9"/>
    <path d="M38.6 34.2 C40.2 32.3 42.3 31.7 44.2 32.3" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="1.7" stroke-linecap="round"/>

    <!-- Small gold heart pip and sparkles -->
    <path d="M17.5 23.5 C15.4 21.8 14.2 20.6 14.2 19.3 C14.2 18.2 15.1 17.4 16.1 17.4 C16.8 17.4 17.3 17.8 17.5 18.3 C17.7 17.8 18.2 17.4 18.9 17.4 C19.9 17.4 20.8 18.2 20.8 19.3 C20.8 20.6 19.6 21.8 17.5 23.5 Z" fill="url(#ht-art-gold)"/>
    <path d="M78 20 L79.3 23.4 L82.7 24.7 L79.3 26 L78 29.4 L76.7 26 L73.3 24.7 L76.7 23.4 Z" fill="#ffe9a8" opacity="0.9"/>
    <path d="M76 68 L76.8 70.2 L79 71 L76.8 71.8 L76 74 L75.2 71.8 L73 71 L75.2 70.2 Z" fill="#5eead4" opacity="0.75"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="15" fill="none" stroke="rgba(246,196,83,0.55)" stroke-width="1.8"/>
  <path d="M20 15.5h48" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ht-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6157"/>
      <stop offset="0.6" stop-color="#0c1b36"/>
      <stop offset="1" stop-color="#070d1e"/>
    </linearGradient>
    <radialGradient id="ht-mini-heart" cx="32%" cy="26%" r="82%">
      <stop offset="0" stop-color="#ffb8c4"/>
      <stop offset="0.38" stop-color="#fb4d68"/>
      <stop offset="0.78" stop-color="#c81e42"/>
      <stop offset="1" stop-color="#7c0f28"/>
    </radialGradient>
    <linearGradient id="ht-mini-ivory" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="1" stop-color="#e2cda6"/>
    </linearGradient>
    <clipPath id="ht-mini-clip"><rect x="6" y="6" width="52" height="52" rx="11"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="11" fill="url(#ht-mini-bg)"/>
  <g clip-path="url(#ht-mini-clip)">
    <circle cx="16" cy="14" r="16" fill="rgba(94,234,212,0.18)"/>
    <circle cx="52" cy="52" r="16" fill="rgba(246,196,83,0.14)"/>
    <g transform="rotate(-8 32 32)">
      <rect x="17" y="11" width="30" height="42" rx="5" fill="url(#ht-mini-ivory)" stroke="#f6c453" stroke-width="1.1"/>
      <rect x="19.3" y="13.3" width="25.4" height="37.4" rx="3.2" fill="none" stroke="rgba(165,111,23,0.32)" stroke-width="0.7"/>
      <path d="M32 45.5 C22.6 37.8 18.4 32.7 18.4 26.8 C18.4 22.3 21.9 19.1 26.1 19.1 C28.8 19.1 30.9 20.5 32 22.6 C33.1 20.5 35.2 19.1 37.9 19.1 C42.1 19.1 45.6 22.3 45.6 26.8 C45.6 32.7 41.4 37.8 32 45.5 Z" fill="url(#ht-mini-heart)" stroke="rgba(124,15,40,0.5)" stroke-width="0.7"/>
      <path d="M24.6 24.8 C25.8 23.4 27.4 22.9 28.9 23.3" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="1.4" stroke-linecap="round"/>
    </g>
    <path d="M50.5 13 L51.6 15.9 L54.5 17 L51.6 18.1 L50.5 21 L49.4 18.1 L46.5 17 L49.4 15.9 Z" fill="#ffe9a8" opacity="0.9"/>
    <path d="M13 45 L14 47.5 L16.5 48.5 L14 49.5 L13 52 L12 49.5 L9.5 48.5 L12 47.5 Z" fill="#5eead4" opacity="0.8"/>
  </g>
  <rect x="6" y="6" width="52" height="52" rx="11" fill="none" stroke="rgba(246,196,83,0.55)" stroke-width="1.8"/>
</svg>`;
