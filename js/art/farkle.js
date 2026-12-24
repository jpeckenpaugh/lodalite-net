// Farkle artwork — inline SVG strings, no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="fkArtBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123541"/>
      <stop offset="0.55" stop-color="#0a1c26"/>
      <stop offset="1" stop-color="#061018"/>
    </linearGradient>
    <linearGradient id="fkArtDie" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.6" stop-color="#f4e7c4"/>
      <stop offset="1" stop-color="#ddc58e"/>
    </linearGradient>
    <linearGradient id="fkArtTeal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2f9a91"/>
      <stop offset="1" stop-color="#114b4a"/>
    </linearGradient>
    <linearGradient id="fkArtGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
    <linearGradient id="fkArtFlame" x1="0" y1="1" x2="0.4" y2="0">
      <stop offset="0" stop-color="#f6c453" stop-opacity="0.15"/>
      <stop offset="0.55" stop-color="#f6c453" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#ffe9ad" stop-opacity="0.95"/>
    </linearGradient>
    <radialGradient id="fkArtGlow" cx="0.5" cy="0.5" r="0.55">
      <stop offset="0" stop-color="#f6c453" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#f6c453" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#fkArtBg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.28"/>
  <circle cx="48" cy="48" r="40" fill="url(#fkArtGlow)"/>
  <g fill="url(#fkArtFlame)">
    <path d="M48 8 C51 15 57 17 55 25 C53 31 48 32 48 38 C48 32 43 31 41 25 C39 17 45 15 48 8 Z"/>
    <path d="M26 16 C27 20 31 22 29 27 C28 30 26 30 26 33 C26 30 24 30 23 27 C21 22 25 20 26 16 Z" fill-opacity="0.7"/>
    <path d="M70 16 C71 20 75 22 73 27 C72 30 70 30 70 33 C70 30 68 30 67 27 C65 22 69 20 70 16 Z" fill-opacity="0.7"/>
  </g>
  <path d="M12 84 C22 78 31 89 41 83 S59 77 69 82 S80 88 86 82" fill="none" stroke="#5eead4" stroke-opacity="0.28" stroke-width="2" stroke-linecap="round"/>
  <g transform="rotate(-16 27 54)">
    <rect x="11" y="39" width="31" height="31" rx="8" fill="#000000" fill-opacity="0.3"/>
    <rect x="9" y="36" width="31" height="31" rx="8" fill="url(#fkArtDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#0f5f5b">
      <circle cx="18" cy="45" r="3.1"/>
      <circle cx="31" cy="45" r="3.1"/>
      <circle cx="24.5" cy="51.5" r="3.1"/>
      <circle cx="18" cy="58" r="3.1"/>
      <circle cx="31" cy="58" r="3.1"/>
    </g>
  </g>
  <g transform="rotate(18 69 54)">
    <rect x="58" y="39" width="31" height="31" rx="8" fill="#000000" fill-opacity="0.3"/>
    <rect x="56" y="36" width="31" height="31" rx="8" fill="url(#fkArtDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#b07b1e">
      <circle cx="65" cy="45" r="3.1"/>
      <circle cx="78" cy="58" r="3.1"/>
      <circle cx="71.5" cy="51.5" r="3.1"/>
    </g>
  </g>
  <g transform="rotate(-3 48 52)">
    <rect x="31" y="29" width="37" height="37" rx="9" fill="#000000" fill-opacity="0.34"/>
    <rect x="29" y="26" width="37" height="37" rx="9" fill="url(#fkArtTeal)" stroke="url(#fkArtGold)" stroke-width="2"/>
    <rect x="30.5" y="27.5" width="34" height="34" rx="7.6" fill="none" stroke="#ffffff" stroke-opacity="0.15"/>
    <g fill="url(#fkArtGold)">
      <circle cx="38" cy="35" r="3.4"/>
      <circle cx="57" cy="35" r="3.4"/>
      <circle cx="47.5" cy="44.5" r="3.4"/>
      <circle cx="38" cy="54" r="3.4"/>
      <circle cx="57" cy="54" r="3.4"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.35">
      <circle cx="37" cy="34" r="0.95"/>
      <circle cx="56" cy="34" r="0.95"/>
      <circle cx="46.5" cy="43.5" r="0.95"/>
      <circle cx="37" cy="53" r="0.95"/>
      <circle cx="56" cy="53" r="0.95"/>
    </g>
  </g>
  <path d="M82 26 L83.5 30 L87.5 31.5 L83.5 33 L82 37 L80.5 33 L76.5 31.5 L80.5 30 Z" fill="url(#fkArtGold)"/>
  <path d="M15 58 L16 60.8 L18.8 61.8 L16 62.8 L15 65.6 L14 62.8 L11.2 61.8 L14 60.8 Z" fill="#5eead4" fill-opacity="0.65"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="fkMiniBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123541"/>
      <stop offset="1" stop-color="#061018"/>
    </linearGradient>
    <linearGradient id="fkMiniDie" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.6" stop-color="#f4e7c4"/>
      <stop offset="1" stop-color="#ddc58e"/>
    </linearGradient>
    <linearGradient id="fkMiniTeal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2f9a91"/>
      <stop offset="1" stop-color="#114b4a"/>
    </linearGradient>
    <linearGradient id="fkMiniGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="15" fill="url(#fkMiniBg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="14.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <path d="M32 5 C34.5 10 39 12 37.5 18 C36 22 32 23 32 27 C32 23 28 22 26.5 18 C25 12 29.5 10 32 5 Z" fill="url(#fkMiniGold)"/>
  <g transform="rotate(-15 19 40)">
    <rect x="8" y="29" width="23" height="23" rx="6" fill="#000000" fill-opacity="0.3"/>
    <rect x="6.5" y="26" width="23" height="23" rx="6" fill="url(#fkMiniDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#0f5f5b">
      <circle cx="13" cy="33" r="2.3"/>
      <circle cx="23" cy="33" r="2.3"/>
      <circle cx="18" cy="37.5" r="2.3"/>
      <circle cx="13" cy="42" r="2.3"/>
      <circle cx="23" cy="42" r="2.3"/>
    </g>
  </g>
  <g transform="rotate(16 45 40)">
    <rect x="34" y="29" width="23" height="23" rx="6" fill="#000000" fill-opacity="0.3"/>
    <rect x="32.5" y="26" width="23" height="23" rx="6" fill="url(#fkMiniTeal)" stroke="url(#fkMiniGold)" stroke-width="1.3"/>
    <g fill="url(#fkMiniGold)">
      <circle cx="39" cy="32.5" r="2.3"/>
      <circle cx="49" cy="32.5" r="2.3"/>
      <circle cx="44" cy="37.5" r="2.3"/>
      <circle cx="39" cy="42.5" r="2.3"/>
      <circle cx="49" cy="42.5" r="2.3"/>
    </g>
  </g>
  <path d="M54 17 L55 19.7 L57.7 20.7 L55 21.7 L54 24.4 L53 21.7 L50.3 20.7 L53 19.7 Z" fill="#5eead4" fill-opacity="0.75"/>
</svg>`;

export default { art, mini };
