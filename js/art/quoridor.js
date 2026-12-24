// Quoridor artwork — inline SVG strings, Lodalite dark/teal/gold gem palette.

const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="qd-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#143442"/>
      <stop offset="0.55" stop-color="#0a1b26"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <linearGradient id="qd-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b6fff3"/>
      <stop offset="0.5" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0d6e66"/>
    </linearGradient>
    <linearGradient id="qd-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3cf"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a620c"/>
    </linearGradient>
    <radialGradient id="qd-art-pawn-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.35" stop-color="#7df3e1"/>
      <stop offset="0.75" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="qd-art-pawn-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.35" stop-color="#ffe6a3"/>
      <stop offset="0.75" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#qd-art-bg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.24"/>
  <rect x="14" y="14" width="68" height="68" rx="8" fill="#0b2029" stroke="#5eead4" stroke-opacity="0.35"/>
  <g stroke="#9fd8d4" stroke-opacity="0.22" stroke-width="1">
    <path d="M14 25 H82"/>
    <path d="M14 36 H82"/>
    <path d="M14 47 H82"/>
    <path d="M14 58 H82"/>
    <path d="M14 69 H82"/>
    <path d="M25 14 V82"/>
    <path d="M36 14 V82"/>
    <path d="M47 14 V82"/>
    <path d="M58 14 V82"/>
    <path d="M69 14 V82"/>
  </g>
  <rect x="14" y="70" width="68" height="12" fill="#f6c453" fill-opacity="0.08"/>
  <rect x="14" y="14" width="68" height="12" fill="#5eead4" fill-opacity="0.08"/>
  <g fill="url(#qd-art-teal)" stroke="#c8fff7" stroke-opacity="0.55" stroke-width="0.8">
    <rect x="24" y="34" width="24" height="5.5" rx="2.75"/>
    <rect x="52" y="56" width="24" height="5.5" rx="2.75"/>
    <rect x="32" y="44" width="5.5" height="22" rx="2.75"/>
  </g>
  <g fill="url(#qd-art-gold)" stroke="#fff3cf" stroke-opacity="0.6" stroke-width="0.8">
    <rect x="40" y="23" width="26" height="5.5" rx="2.75"/>
    <rect x="56" y="36" width="5.5" height="24" rx="2.75"/>
    <rect x="20" y="58" width="20" height="5.5" rx="2.75"/>
  </g>
  <g>
    <circle cx="48" cy="72" r="8" fill="#04141a" opacity="0.55"/>
    <circle cx="48" cy="70" r="7" fill="url(#qd-art-pawn-teal)" stroke="#e6fffb" stroke-width="1.1"/>
    <circle cx="45.8" cy="67.6" r="2.2" fill="#ffffff" opacity="0.6"/>
  </g>
  <g>
    <circle cx="48" cy="24" r="8" fill="#04141a" opacity="0.55"/>
    <circle cx="48" cy="22" r="7" fill="url(#qd-art-pawn-gold)" stroke="#fff8e1" stroke-width="1.1"/>
    <circle cx="45.8" cy="19.6" r="2.2" fill="#ffffff" opacity="0.6"/>
  </g>
  <path d="M18 12 H78" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="qd-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#143442"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <radialGradient id="qd-mini-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.4" stop-color="#7df3e1"/>
      <stop offset="0.8" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="qd-mini-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.4" stop-color="#ffe6a3"/>
      <stop offset="0.8" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#qd-mini-bg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <rect x="10" y="10" width="44" height="44" rx="5" fill="#0b2029" stroke="#5eead4" stroke-opacity="0.35"/>
  <g stroke="#9fd8d4" stroke-opacity="0.25" stroke-width="1">
    <path d="M10 21 H54"/>
    <path d="M10 32 H54"/>
    <path d="M10 43 H54"/>
    <path d="M21 10 V54"/>
    <path d="M32 10 V54"/>
    <path d="M43 10 V54"/>
  </g>
  <g fill="#2dd4bf" stroke="#c8fff7" stroke-opacity="0.55" stroke-width="0.6">
    <rect x="17" y="25" width="17" height="4" rx="2"/>
    <rect x="32" y="36" width="17" height="4" rx="2"/>
    <rect x="22" y="32" width="4" height="15" rx="2"/>
  </g>
  <g fill="#f6c453" stroke="#fff3cf" stroke-opacity="0.6" stroke-width="0.6">
    <rect x="29" y="17" width="18" height="4" rx="2"/>
    <rect x="39" y="25" width="4" height="17" rx="2"/>
  </g>
  <circle cx="32" cy="49" r="5.4" fill="#04141a" opacity="0.5"/>
  <circle cx="32" cy="47.6" r="4.8" fill="url(#qd-mini-teal)" stroke="#e6fffb" stroke-width="0.9"/>
  <circle cx="32" cy="16" r="5.4" fill="#04141a" opacity="0.5"/>
  <circle cx="32" cy="14.6" r="4.8" fill="url(#qd-mini-gold)" stroke="#fff8e1" stroke-width="0.9"/>
</svg>`;

export { art, mini };
export default { art, mini };
