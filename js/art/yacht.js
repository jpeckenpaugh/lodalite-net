// Yacht artwork — inline SVG strings, no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ycArtBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="0.58" stop-color="#0a1c26"/>
      <stop offset="1" stop-color="#07131b"/>
    </linearGradient>
    <linearGradient id="ycArtDie" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.6" stop-color="#f4e7c4"/>
      <stop offset="1" stop-color="#dfc994"/>
    </linearGradient>
    <linearGradient id="ycArtTeal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2f8f89"/>
      <stop offset="1" stop-color="#114b4a"/>
    </linearGradient>
    <linearGradient id="ycArtGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
    <radialGradient id="ycArtGlow" cx="0.5" cy="0.42" r="0.62">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#ycArtBg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.28"/>
  <circle cx="48" cy="46" r="38" fill="url(#ycArtGlow)"/>
  <path d="M12 84 C22 78 31 90 41 84 S59 78 69 83 S80 89 86 83" fill="none" stroke="#5eead4" stroke-opacity="0.3" stroke-width="2" stroke-linecap="round"/>
  <path d="M79 13 L81 18 L86 20 L81 22 L79 27 L77 22 L72 20 L77 18 Z" fill="url(#ycArtGold)"/>
  <path d="M15 18 L16.3 21.2 L19.5 22.5 L16.3 23.8 L15 27 L13.7 23.8 L10.5 22.5 L13.7 21.2 Z" fill="#5eead4" fill-opacity="0.65"/>
  <g transform="rotate(-14 26 61)">
    <rect x="10" y="47" width="35" height="35" rx="9" fill="#000000" fill-opacity="0.3"/>
    <rect x="8" y="43" width="35" height="35" rx="8" fill="url(#ycArtDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#0f5f5b">
      <circle cx="16" cy="51" r="3.4"/>
      <circle cx="35" cy="51" r="3.4"/>
      <circle cx="16" cy="70" r="3.4"/>
      <circle cx="35" cy="70" r="3.4"/>
      <circle cx="25.5" cy="60.5" r="3.4"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.22">
      <circle cx="15.1" cy="50" r="1"/>
      <circle cx="34.1" cy="50" r="1"/>
      <circle cx="15.1" cy="69" r="1"/>
      <circle cx="34.1" cy="69" r="1"/>
      <circle cx="24.6" cy="59.5" r="1"/>
    </g>
  </g>
  <g transform="rotate(14 69 61)">
    <rect x="55" y="47" width="35" height="35" rx="9" fill="#000000" fill-opacity="0.3"/>
    <rect x="53" y="43" width="35" height="35" rx="8" fill="url(#ycArtDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#b07b1e">
      <circle cx="61" cy="51" r="3.4"/>
      <circle cx="80" cy="51" r="3.4"/>
      <circle cx="61" cy="70" r="3.4"/>
      <circle cx="80" cy="70" r="3.4"/>
      <circle cx="70.5" cy="60.5" r="3.4"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.3">
      <circle cx="60.1" cy="50" r="1"/>
      <circle cx="79.1" cy="50" r="1"/>
      <circle cx="60.1" cy="69" r="1"/>
      <circle cx="79.1" cy="69" r="1"/>
      <circle cx="69.6" cy="59.5" r="1"/>
    </g>
  </g>
  <g transform="rotate(-4 48 35)">
    <rect x="32" y="19" width="37" height="37" rx="9" fill="#000000" fill-opacity="0.34"/>
    <rect x="30" y="15" width="37" height="37" rx="9" fill="url(#ycArtTeal)" stroke="#f6c453" stroke-opacity="0.85" stroke-width="1.6"/>
    <rect x="31.5" y="16.5" width="34" height="34" rx="7.6" fill="none" stroke="#ffffff" stroke-opacity="0.16"/>
    <g fill="url(#ycArtGold)">
      <circle cx="39" cy="24" r="3.8"/>
      <circle cx="58" cy="24" r="3.8"/>
      <circle cx="39" cy="43" r="3.8"/>
      <circle cx="58" cy="43" r="3.8"/>
      <circle cx="48.5" cy="33.5" r="3.8"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.38">
      <circle cx="37.8" cy="22.8" r="1.1"/>
      <circle cx="56.8" cy="22.8" r="1.1"/>
      <circle cx="37.8" cy="41.8" r="1.1"/>
      <circle cx="56.8" cy="41.8" r="1.1"/>
      <circle cx="47.3" cy="32.3" r="1.1"/>
    </g>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ycMiniBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="1" stop-color="#07131b"/>
    </linearGradient>
    <linearGradient id="ycMiniDie" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.6" stop-color="#f4e7c4"/>
      <stop offset="1" stop-color="#dfc994"/>
    </linearGradient>
    <linearGradient id="ycMiniTeal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2f8f89"/>
      <stop offset="1" stop-color="#114b4a"/>
    </linearGradient>
    <linearGradient id="ycMiniGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#ycMiniBg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <path d="M9 56 C16 52 22 59 29 56 S42 52 49 55 S56 58 58 55" fill="none" stroke="#5eead4" stroke-opacity="0.3" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M49 10 L50.4 13.6 L54 15 L50.4 16.4 L49 20 L47.6 16.4 L44 15 L47.6 13.6 Z" fill="url(#ycMiniGold)"/>
  <g transform="rotate(-13 23 38)">
    <rect x="12" y="28" width="25" height="25" rx="6.5" fill="#000000" fill-opacity="0.3"/>
    <rect x="10.5" y="25" width="25" height="25" rx="6" fill="url(#ycMiniDie)" stroke="#ffffff" stroke-opacity="0.4"/>
    <g fill="#0f5f5b">
      <circle cx="16.5" cy="31" r="2.5"/>
      <circle cx="29.5" cy="31" r="2.5"/>
      <circle cx="16.5" cy="44" r="2.5"/>
      <circle cx="29.5" cy="44" r="2.5"/>
      <circle cx="23" cy="37.5" r="2.5"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.24">
      <circle cx="15.7" cy="30.2" r="0.8"/>
      <circle cx="28.7" cy="30.2" r="0.8"/>
      <circle cx="15.7" cy="43.2" r="0.8"/>
      <circle cx="28.7" cy="43.2" r="0.8"/>
      <circle cx="22.2" cy="36.7" r="0.8"/>
    </g>
  </g>
  <g transform="rotate(13 41 37)">
    <rect x="30" y="26" width="26" height="26" rx="7" fill="#000000" fill-opacity="0.32"/>
    <rect x="28" y="23" width="26" height="26" rx="6.5" fill="url(#ycMiniTeal)" stroke="#f6c453" stroke-opacity="0.85" stroke-width="1.2"/>
    <g fill="url(#ycMiniGold)">
      <circle cx="34.5" cy="29.5" r="2.7"/>
      <circle cx="47.5" cy="29.5" r="2.7"/>
      <circle cx="34.5" cy="42.5" r="2.7"/>
      <circle cx="47.5" cy="42.5" r="2.7"/>
      <circle cx="41" cy="36" r="2.7"/>
    </g>
    <g fill="#ffffff" fill-opacity="0.38">
      <circle cx="33.6" cy="28.6" r="0.85"/>
      <circle cx="46.6" cy="28.6" r="0.85"/>
      <circle cx="33.6" cy="41.6" r="0.85"/>
      <circle cx="46.6" cy="41.6" r="0.85"/>
      <circle cx="40.1" cy="35.1" r="0.85"/>
    </g>
  </g>
</svg>`;

export default { art, mini };
