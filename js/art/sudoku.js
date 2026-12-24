// Sudoku artwork — Lodalite dark/teal/gold palette: a 9x9 puzzle board with
// box borders, ivory givens, gold user digits and a glowing selected cell.
// Inline SVG only (no external assets). Gradient ids are prefixed sk-art- /
// sk-mini- to avoid page clashes.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sk-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="sk-art-glow" cx="50%" cy="40%" r="58%">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.28"/>
      <stop offset="0.6" stop-color="#5eead4" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sk-art-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b2932"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <linearGradient id="sk-art-sel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#2dd4bf" stop-opacity="0.18"/>
    </linearGradient>
    <linearGradient id="sk-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#sk-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#sk-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="#f6c453" stroke-opacity="0.5" stroke-width="1.8"/>

  <!-- Puzzle board -->
  <rect x="17" y="17" width="62" height="62" rx="6" fill="url(#sk-art-panel)" stroke="#5eead4" stroke-opacity="0.55" stroke-width="1.4"/>

  <!-- 3x3 box grid -->
  <g stroke="#5eead4" stroke-opacity="0.42" stroke-width="1">
    <path d="M37.7 18v60"/>
    <path d="M58.3 18v60"/>
    <path d="M18 37.7h60"/>
    <path d="M18 58.3h60"/>
  </g>
  <!-- 9x9 cell grid -->
  <g stroke="#5eead4" stroke-opacity="0.14" stroke-width="0.6">
    <path d="M23.9 18v60"/>
    <path d="M30.8 18v60"/>
    <path d="M44.6 18v60"/>
    <path d="M51.4 18v60"/>
    <path d="M65.2 18v60"/>
    <path d="M72.1 18v60"/>
    <path d="M18 23.9h60"/>
    <path d="M18 30.8h60"/>
    <path d="M18 44.6h60"/>
    <path d="M18 51.4h60"/>
    <path d="M18 65.2h60"/>
    <path d="M18 72.1h60"/>
  </g>

  <!-- Selected cell glow -->
  <rect x="38.4" y="38.4" width="19.2" height="19.2" fill="url(#sk-art-sel)" stroke="#5eead4" stroke-width="1.1" stroke-opacity="0.85"/>

  <!-- Given digits (ivory) -->
  <g fill="#e9f6f4" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="7.4" text-anchor="middle">
    <text x="21.7" y="25.6">5</text>
    <text x="27.8" y="26.5">3</text>
    <text x="49.6" y="25.9">7</text>
    <text x="70.4" y="26.5">1</text>
    <text x="21.7" y="46.5">6</text>
    <text x="70.4" y="46.2">9</text>
    <text x="27.8" y="67.4">8</text>
    <text x="49.6" y="67.0">2</text>
    <text x="70.4" y="67.4">4</text>
  </g>

  <!-- User digits (gold) -->
  <g fill="url(#sk-art-gold)" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="8.2" text-anchor="middle">
    <text x="49.6" y="46.4">5</text>
    <text x="45.6" y="67.0">9</text>
    <text x="26.2" y="46.2">3</text>
  </g>

  <!-- Sparkles -->
  <path d="M80 14 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6 z" fill="#f6c453" opacity="0.92"/>
  <path d="M13 70 l1 2.5 2.5 1 -2.5 1 -1 2.5 -1 -2.5 -2.5 -1 2.5 -1 z" fill="#5eead4" opacity="0.85"/>
  <circle cx="82" cy="52" r="1.5" fill="#5eead4" opacity="0.8"/>
  <circle cx="17" cy="12" r="1.4" fill="#f6c453" opacity="0.8"/>

  <path d="M18 13h60" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sk-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155e56"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <linearGradient id="sk-mini-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b2932"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <linearGradient id="sk-mini-sel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#2dd4bf" stop-opacity="0.18"/>
    </linearGradient>
    <linearGradient id="sk-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="5" y="5" width="54" height="54" rx="13" fill="url(#sk-mini-bg)"/>
  <rect x="5" y="5" width="54" height="54" rx="13" fill="none" stroke="#f6c453" stroke-opacity="0.5" stroke-width="1.8"/>

  <!-- Mini board -->
  <rect x="12" y="12" width="40" height="40" rx="4" fill="url(#sk-mini-panel)" stroke="#5eead4" stroke-opacity="0.55" stroke-width="1.1"/>
  <g stroke="#5eead4" stroke-opacity="0.42" stroke-width="0.9">
    <path d="M25.3 13v38"/>
    <path d="M38.7 13v38"/>
    <path d="M13 25.3h38"/>
    <path d="M13 38.7h38"/>
  </g>

  <!-- Selected cell -->
  <rect x="25.8" y="25.8" width="12.4" height="12.4" fill="url(#sk-mini-sel)" stroke="#5eead4" stroke-width="0.9" stroke-opacity="0.85"/>

  <!-- Givens -->
  <g fill="#e9f6f4" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="6.4" text-anchor="middle">
    <text x="16" y="22">5</text>
    <text x="22.4" y="22.4">3</text>
    <text x="35.8" y="22">7</text>
    <text x="48.8" y="22.4">1</text>
    <text x="16" y="35.8">6</text>
    <text x="48.8" y="35.6">9</text>
    <text x="22.4" y="49.4">8</text>
    <text x="48.8" y="49.4">4</text>
  </g>
  <g fill="url(#sk-mini-gold)" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="900" font-size="7" text-anchor="middle">
    <text x="32" y="35.5">5</text>
    <text x="29" y="49.2">9</text>
  </g>

  <!-- Sparkles -->
  <path d="M53 8 l1.1 2.8 2.8 1.1 -2.8 1.1 -1.1 2.8 -1.1 -2.8 -2.8 -1.1 2.8 -1.1 z" fill="#f6c453" opacity="0.92"/>
  <circle cx="10" cy="55" r="1.2" fill="#5eead4" opacity="0.8"/>
  <path d="M11 48 q9 3 20 0" fill="none" stroke="#f6c453" stroke-opacity="0.45" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;
