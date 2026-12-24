// Abalone artwork — inline SVG strings, Lodalite dark/teal/gold gem palette.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ab-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#143442"/>
      <stop offset="0.55" stop-color="#0a1b26"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <linearGradient id="ab-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1c4352"/>
      <stop offset="1" stop-color="#0b1d28"/>
    </linearGradient>
    <radialGradient id="ab-art-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.3" stop-color="#7df3e1"/>
      <stop offset="0.72" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="ab-art-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.3" stop-color="#ffe6a3"/>
      <stop offset="0.72" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
    <linearGradient id="ab-art-rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b6fff3"/>
      <stop offset="0.5" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="92" height="92" rx="20" fill="url(#ab-art-bg)"/>
  <rect x="2" y="2" width="92" height="92" rx="20" fill="none" stroke="url(#ab-art-rim)" stroke-width="1.6" opacity="0.7"/>
  <polygon points="48,11 79,29 79,67 48,85 17,67 17,29" fill="url(#ab-art-board)" stroke="#5eead4" stroke-width="2" stroke-linejoin="round"/>
  <g fill="none" stroke="#8fd6d2" stroke-width="1" opacity="0.28">
    <polygon points="48,21 62,29 62,45 48,53 34,45 34,29"/>
    <polygon points="62,29 76,37 76,53 62,61 48,53 48,45" transform="translate(0 0)"/>
    <polygon points="34,45 48,53 48,69 34,77 20,69 20,53"/>
    <polygon points="62,45 76,53 76,69 62,77 48,69 48,53"/>
  </g>
  <g>
    <circle cx="34" cy="35" r="7.4" fill="url(#ab-art-teal)" stroke="#d8fffa" stroke-width="1"/>
    <circle cx="48" cy="35" r="7.4" fill="url(#ab-art-teal)" stroke="#d8fffa" stroke-width="1"/>
    <circle cx="62" cy="35" r="7.4" fill="url(#ab-art-teal)" stroke="#d8fffa" stroke-width="1"/>
    <circle cx="41" cy="47" r="7.4" fill="url(#ab-art-teal)" stroke="#d8fffa" stroke-width="1"/>
    <circle cx="55" cy="47" r="7.4" fill="url(#ab-art-teal)" stroke="#d8fffa" stroke-width="1"/>
  </g>
  <g>
    <circle cx="41" cy="72" r="7.4" fill="url(#ab-art-gold)" stroke="#fff7df" stroke-width="1"/>
    <circle cx="55" cy="72" r="7.4" fill="url(#ab-art-gold)" stroke="#fff7df" stroke-width="1"/>
    <circle cx="69" cy="64" r="7.4" fill="url(#ab-art-gold)" stroke="#fff7df" stroke-width="1"/>
    <circle cx="34" cy="60" r="7.4" fill="url(#ab-art-gold)" stroke="#fff7df" stroke-width="1"/>
  </g>
  <path d="M48 88 L48 76" stroke="#ffe6a3" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M43 81 L48 75 L53 81" fill="none" stroke="#ffe6a3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M27 59 C29 51 39 49 44 55" fill="none" stroke="#5eead4" stroke-width="2" stroke-linecap="round" opacity="0.85"/>
  <ellipse cx="48" cy="48" rx="1.8" ry="1.8" fill="#0b1d28"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ab-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12303d"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <radialGradient id="ab-mini-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.35" stop-color="#7df3e1"/>
      <stop offset="0.75" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="ab-mini-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.35" stop-color="#ffe6a3"/>
      <stop offset="0.75" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#ab-mini-bg)"/>
  <polygon points="32,6 54,19 54,45 32,58 10,45 10,19" fill="#0e2531" stroke="#5eead4" stroke-width="1.8" stroke-linejoin="round"/>
  <circle cx="32" cy="19" r="5.2" fill="url(#ab-mini-teal)" stroke="#d8fffa" stroke-width="0.9"/>
  <circle cx="23" cy="24" r="5.2" fill="url(#ab-mini-teal)" stroke="#d8fffa" stroke-width="0.9"/>
  <circle cx="41" cy="24" r="5.2" fill="url(#ab-mini-gold)" stroke="#fff7df" stroke-width="0.9"/>
  <circle cx="32" cy="29" r="5.8" fill="url(#ab-mini-teal)" stroke="#d8fffa" stroke-width="0.9"/>
  <circle cx="41" cy="34" r="5.2" fill="url(#ab-mini-gold)" stroke="#fff7df" stroke-width="0.9"/>
  <circle cx="23" cy="34" r="5.2" fill="url(#ab-mini-gold)" stroke="#fff7df" stroke-width="0.9"/>
  <circle cx="32" cy="43" r="5.4" fill="url(#ab-mini-gold)" stroke="#fff7df" stroke-width="0.9"/>
  <path d="M32 55 L32 47" stroke="#ffe6a3" stroke-width="2" stroke-linecap="round"/>
  <path d="M28 50 L32 46 L36 50" fill="none" stroke="#ffe6a3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export default { art, mini };
