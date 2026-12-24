// KenKen artwork — Lodalite dark/teal/gold palette with periwinkle cage
// accent: a 4x4 arithmetic cage board with Latin digits, + × − ÷ marks and
// glowing cage outlines. Inline SVG only (no external assets). Gradient ids
// are prefixed kk-art- / kk-mini- to avoid page clashes.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="kk-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155a55"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="kk-art-glow" cx="46%" cy="40%" r="60%">
      <stop offset="0" stop-color="#8ea2ff" stop-opacity="0.3"/>
      <stop offset="0.6" stop-color="#5eead4" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="kk-art-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b2932"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <linearGradient id="kk-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="kk-art-cage" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b7c4ff"/>
      <stop offset="1" stop-color="#6f86ff"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#kk-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#kk-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="#f6c453" stroke-opacity="0.5" stroke-width="1.8"/>

  <!-- Puzzle board -->
  <rect x="17" y="17" width="62" height="62" rx="5" fill="url(#kk-art-panel)" stroke="#8ea2ff" stroke-opacity="0.6" stroke-width="1.3"/>

  <!-- Thin cell grid -->
  <g stroke="#5eead4" stroke-opacity="0.14" stroke-width="0.7">
    <path d="M32.5 18v60"/>
    <path d="M48 18v60"/>
    <path d="M63.5 18v60"/>
    <path d="M18 32.5h60"/>
    <path d="M18 48h60"/>
    <path d="M18 63.5h60"/>
  </g>

  <!-- Arithmetic cages -->
  <g fill="#8ea2ff" fill-opacity="0.06" stroke="url(#kk-art-cage)" stroke-width="1.9" stroke-linejoin="round">
    <rect x="17" y="17" width="31" height="15.5"/>
    <rect x="48" y="17" width="31" height="15.5"/>
    <rect x="17" y="32.5" width="31" height="15.5"/>
    <rect x="48" y="32.5" width="31" height="31"/>
    <rect x="17" y="48" width="15.5" height="31"/>
    <rect x="32.5" y="48" width="15.5" height="31"/>
    <rect x="48" y="63.5" width="31" height="15.5"/>
  </g>

  <!-- Cage labels -->
  <g fill="#c4ceff" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="5.6" text-anchor="start">
    <text x="19.4" y="24.2">5+</text>
    <text x="50.4" y="24.2">3×</text>
    <text x="19.4" y="39.7">1−</text>
    <text x="50.4" y="39.7">24×</text>
    <text x="19.4" y="55.2">6+</text>
    <text x="34.9" y="55.2">4+</text>
    <text x="50.4" y="70.7">7+</text>
  </g>

  <!-- Latin square digits -->
  <g fill="url(#kk-art-gold)" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="9.4" text-anchor="middle">
    <text x="24.6" y="30.4">3</text>
    <text x="40.1" y="30.4">4</text>
    <text x="55.6" y="30.4">2</text>
    <text x="71.1" y="30.4">1</text>
    <text x="24.6" y="45.9">1</text>
    <text x="40.1" y="45.9">2</text>
    <text x="55.6" y="45.9">4</text>
    <text x="71.1" y="45.9">3</text>
    <text x="24.6" y="61.4">4</text>
    <text x="40.1" y="61.4">3</text>
    <text x="55.6" y="61.4">1</text>
    <text x="71.1" y="61.4">2</text>
    <text x="24.6" y="76.9">2</text>
    <text x="40.1" y="76.9">1</text>
    <text x="55.6" y="76.9">3</text>
    <text x="71.1" y="76.9">4</text>
  </g>

  <!-- Selected cell glow -->
  <rect x="48.4" y="48.4" width="14.7" height="14.7" fill="#5eead4" fill-opacity="0.12" stroke="#f6c453" stroke-width="1.2"/>

  <!-- Floating math badges and sparkles -->
  <circle cx="82" cy="13" r="5.4" fill="#0b2e38" stroke="#8ea2ff" stroke-opacity="0.7" stroke-width="1.1"/>
  <text x="82" y="15.7" fill="#f6c453" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="7.4" text-anchor="middle">+</text>
  <circle cx="13" cy="81" r="4.8" fill="#0b2e38" stroke="#5eead4" stroke-opacity="0.6" stroke-width="1.1"/>
  <text x="13" y="83.4" fill="#7ff2e1" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="6.6" text-anchor="middle">÷</text>
  <path d="M13 12 l1.5 3.7 3.7 1.5 -3.7 1.5 -1.5 3.7 -1.5 -3.7 -3.7 -1.5 3.7 -1.5 z" fill="#f6c453" opacity="0.9"/>
  <circle cx="86" cy="52" r="1.5" fill="#5eead4" opacity="0.8"/>
  <circle cx="33" cy="87" r="1.3" fill="#8ea2ff" opacity="0.9"/>
  <path d="M18 12.5h60" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.3" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="kk-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155e56"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <linearGradient id="kk-mini-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b2932"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <linearGradient id="kk-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="5" y="5" width="54" height="54" rx="13" fill="url(#kk-mini-bg)"/>
  <rect x="5" y="5" width="54" height="54" rx="13" fill="none" stroke="#f6c453" stroke-opacity="0.5" stroke-width="1.8"/>

  <!-- Mini 4x4 cage board -->
  <rect x="11" y="11" width="42" height="42" rx="4" fill="url(#kk-mini-panel)" stroke="#8ea2ff" stroke-opacity="0.65" stroke-width="1.1"/>

  <g stroke="#5eead4" stroke-opacity="0.15" stroke-width="0.6">
    <path d="M21.5 12v40"/>
    <path d="M32 12v40"/>
    <path d="M42.5 12v40"/>
    <path d="M12 21.5h40"/>
    <path d="M12 32h40"/>
    <path d="M12 42.5h40"/>
  </g>

  <g fill="#8ea2ff" fill-opacity="0.07" stroke="#8ea2ff" stroke-width="1.5" stroke-linejoin="round">
    <rect x="11" y="11" width="21" height="10.5"/>
    <rect x="32" y="11" width="21" height="10.5"/>
    <rect x="11" y="21.5" width="21" height="10.5"/>
    <rect x="32" y="21.5" width="21" height="21"/>
    <rect x="11" y="32" width="10.5" height="21"/>
    <rect x="21.5" y="32" width="10.5" height="21"/>
    <rect x="32" y="42.5" width="21" height="10.5"/>
  </g>

  <g fill="#c4ceff" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="3.8">
    <text x="12.6" y="15.7">5+</text>
    <text x="33.6" y="15.7">3×</text>
    <text x="12.6" y="26.2">1−</text>
    <text x="33.6" y="26.2">24×</text>
    <text x="12.6" y="36.7">6+</text>
    <text x="23.1" y="36.7">4+</text>
    <text x="33.6" y="47.2">7+</text>
  </g>

  <g fill="url(#kk-mini-gold)" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="6.6" text-anchor="middle">
    <text x="16.2" y="19.8">3</text>
    <text x="26.7" y="19.8">4</text>
    <text x="37.2" y="19.8">2</text>
    <text x="47.7" y="19.8">1</text>
    <text x="16.2" y="30.3">1</text>
    <text x="26.7" y="30.3">2</text>
    <text x="37.2" y="30.3">4</text>
    <text x="47.7" y="30.3">3</text>
    <text x="16.2" y="40.8">4</text>
    <text x="26.7" y="40.8">3</text>
    <text x="37.2" y="40.8">1</text>
    <text x="47.7" y="40.8">2</text>
    <text x="16.2" y="51.3">2</text>
    <text x="26.7" y="51.3">1</text>
    <text x="37.2" y="51.3">3</text>
    <text x="47.7" y="51.3">4</text>
  </g>

  <rect x="32.4" y="32.4" width="9.7" height="9.7" fill="#5eead4" fill-opacity="0.13" stroke="#f6c453" stroke-width="1"/>

  <circle cx="56" cy="9" r="3.7" fill="#0b2e38" stroke="#8ea2ff" stroke-opacity="0.7" stroke-width="0.9"/>
  <text x="56" y="10.9" fill="#f6c453" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="5.2" text-anchor="middle">+</text>
  <path d="M9 9 l1 2.5 2.5 1 -2.5 1 -1 2.5 -1 -2.5 -2.5 -1 2.5 -1 z" fill="#f6c453" opacity="0.92"/>
  <circle cx="8" cy="55" r="1.2" fill="#5eead4" opacity="0.85"/>
  <path d="M11 48 q9 3 20 0" fill="none" stroke="#f6c453" stroke-opacity="0.42" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;
