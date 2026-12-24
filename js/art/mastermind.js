// Mastermind artwork — Lodalite dark/teal/gold palette, four color pegs on a
// code panel with black/white feedback pegs. Inline SVG only (no external
// assets). Gradient ids are prefixed mm-art- / mm-mini- to avoid page clashes.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="mm-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="mm-art-glow" cx="50%" cy="38%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.32)"/>
      <stop offset="0.6" stop-color="rgba(94,234,212,.06)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="mm-art-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a2630"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <radialGradient id="mm-art-c0" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ffd0d7"/>
      <stop offset="0.55" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#9f1239"/>
    </radialGradient>
    <radialGradient id="mm-art-c1" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#fff3c7"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#a16207"/>
    </radialGradient>
    <radialGradient id="mm-art-c2" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#c4fff8"/>
      <stop offset="0.55" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0f766e"/>
    </radialGradient>
    <radialGradient id="mm-art-c4" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ede5ff"/>
      <stop offset="0.55" stop-color="#a78bfa"/>
      <stop offset="1" stop-color="#5b21b6"/>
    </radialGradient>
    <radialGradient id="mm-art-dark" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#55606d"/>
      <stop offset="0.5" stop-color="#111820"/>
      <stop offset="1" stop-color="#020406"/>
    </radialGradient>
    <radialGradient id="mm-art-light" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.6" stop-color="#f1e9d2"/>
      <stop offset="1" stop-color="#b8aa88"/>
    </radialGradient>
    <linearGradient id="mm-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#mm-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#mm-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>

  <!-- Code panel -->
  <rect x="13" y="17" width="70" height="58" rx="12" fill="url(#mm-art-panel)" stroke="rgba(94,234,212,.34)" stroke-width="1.3"/>
  <rect x="15" y="19" width="66" height="54" rx="10" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1"/>
  <path d="M22 22h52" stroke="rgba(246,196,83,.4)" stroke-width="1.4" stroke-linecap="round"/>

  <!-- Guess row: four colored code pegs -->
  <g stroke="rgba(255,255,255,.38)" stroke-width="0.8">
    <circle cx="25" cy="36" r="6.6" fill="url(#mm-art-c0)"/>
    <circle cx="40.3" cy="36" r="6.6" fill="url(#mm-art-c1)"/>
    <circle cx="55.6" cy="36" r="6.6" fill="url(#mm-art-c2)"/>
    <circle cx="71" cy="36" r="6.6" fill="url(#mm-art-c4)"/>
  </g>
  <g fill="rgba(255,255,255,.55)">
    <ellipse cx="22.8" cy="33.4" rx="1.7" ry="1.1" transform="rotate(-28 22.8 33.4)"/>
    <ellipse cx="38.1" cy="33.4" rx="1.7" ry="1.1" transform="rotate(-28 38.1 33.4)"/>
    <ellipse cx="53.4" cy="33.4" rx="1.7" ry="1.1" transform="rotate(-28 53.4 33.4)"/>
    <ellipse cx="68.8" cy="33.4" rx="1.7" ry="1.1" transform="rotate(-28 68.8 33.4)"/>
  </g>

  <!-- Feedback: 2 exact (dark) + 2 misplaced (ivory) -->
  <g>
    <circle cx="44.4" cy="53" r="3.1" fill="url(#mm-art-dark)" stroke="url(#mm-art-gold)" stroke-width="0.9"/>
    <circle cx="52.8" cy="53" r="3.1" fill="url(#mm-art-dark)" stroke="url(#mm-art-gold)" stroke-width="0.9"/>
    <circle cx="44.4" cy="61.4" r="3.1" fill="url(#mm-art-light)" stroke="rgba(60,42,8,.45)" stroke-width="0.7"/>
    <circle cx="52.8" cy="61.4" r="3.1" fill="url(#mm-art-light)" stroke="rgba(60,42,8,.45)" stroke-width="0.7"/>
  </g>
  <!-- Open peg slots -->
  <g fill="none" stroke="rgba(143,185,182,.42)" stroke-width="1" stroke-dasharray="2 2">
    <circle cx="28" cy="55" r="3.4"/>
    <circle cx="68" cy="55" r="3.4"/>
  </g>

  <!-- Cracked-code sparks -->
  <path d="M78 14 l1.7 4.3 4.3 1.7 -4.3 1.7 -1.7 4.3 -1.7 -4.3 -4.3 -1.7 4.3 -1.7 z" fill="#f6c453" opacity=".92"/>
  <path d="M14 72 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1 z" fill="#5eead4" opacity=".85"/>
  <circle cx="82" cy="48" r="1.6" fill="#5eead4" opacity=".8"/>
  <circle cx="19" cy="12" r="1.5" fill="#f6c453" opacity=".8"/>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.8"/>
  <path d="M18 13h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="mm-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155e56"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <linearGradient id="mm-mini-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a2630"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <radialGradient id="mm-mini-c0" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ffd0d7"/>
      <stop offset="0.55" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#9f1239"/>
    </radialGradient>
    <radialGradient id="mm-mini-c1" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#fff3c7"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#a16207"/>
    </radialGradient>
    <radialGradient id="mm-mini-c2" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#c4fff8"/>
      <stop offset="0.55" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0f766e"/>
    </radialGradient>
    <radialGradient id="mm-mini-c4" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ede5ff"/>
      <stop offset="0.55" stop-color="#a78bfa"/>
      <stop offset="1" stop-color="#5b21b6"/>
    </radialGradient>
    <radialGradient id="mm-mini-dark" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#55606d"/>
      <stop offset="0.5" stop-color="#111820"/>
      <stop offset="1" stop-color="#020406"/>
    </radialGradient>
    <radialGradient id="mm-mini-light" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.6" stop-color="#f1e9d2"/>
      <stop offset="1" stop-color="#b8aa88"/>
    </radialGradient>
  </defs>

  <rect x="5" y="5" width="54" height="54" rx="13" fill="url(#mm-mini-bg)"/>
  <rect x="5" y="5" width="54" height="54" rx="13" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>

  <!-- Code panel -->
  <rect x="9" y="12" width="46" height="40" rx="8" fill="url(#mm-mini-panel)" stroke="rgba(94,234,212,.32)" stroke-width="1"/>
  <path d="M15 16h34" stroke="rgba(246,196,83,.4)" stroke-width="1.1" stroke-linecap="round"/>

  <!-- Four pegs -->
  <g stroke="rgba(255,255,255,.36)" stroke-width="0.6">
    <circle cx="17.5" cy="25" r="4.3" fill="url(#mm-mini-c0)"/>
    <circle cx="27.5" cy="25" r="4.3" fill="url(#mm-mini-c1)"/>
    <circle cx="37.5" cy="25" r="4.3" fill="url(#mm-mini-c2)"/>
    <circle cx="47.5" cy="25" r="4.3" fill="url(#mm-mini-c4)"/>
  </g>
  <g fill="rgba(255,255,255,.55)">
    <ellipse cx="16" cy="23.4" rx="1.1" ry="0.7" transform="rotate(-28 16 23.4)"/>
    <ellipse cx="26" cy="23.4" rx="1.1" ry="0.7" transform="rotate(-28 26 23.4)"/>
    <ellipse cx="36" cy="23.4" rx="1.1" ry="0.7" transform="rotate(-28 36 23.4)"/>
    <ellipse cx="46" cy="23.4" rx="1.1" ry="0.7" transform="rotate(-28 46 23.4)"/>
  </g>

  <!-- Feedback 2x2 -->
  <g>
    <circle cx="29.4" cy="36.4" r="2.2" fill="url(#mm-mini-dark)" stroke="#f6c453" stroke-width="0.6"/>
    <circle cx="35" cy="36.4" r="2.2" fill="url(#mm-mini-dark)" stroke="#f6c453" stroke-width="0.6"/>
    <circle cx="29.4" cy="42.2" r="2.2" fill="url(#mm-mini-light)" stroke="rgba(60,42,8,.45)" stroke-width="0.5"/>
    <circle cx="35" cy="42.2" r="2.2" fill="url(#mm-mini-light)" stroke="rgba(60,42,8,.45)" stroke-width="0.5"/>
  </g>
  <g fill="none" stroke="rgba(143,185,182,.45)" stroke-width="0.8" stroke-dasharray="1.6 1.6">
    <circle cx="19" cy="39.4" r="2.4"/>
    <circle cx="45.4" cy="39.4" r="2.4"/>
  </g>

  <!-- Sparkles -->
  <path d="M51 8 l1.1 2.8 2.8 1.1 -2.8 1.1 -1.1 2.8 -1.1 -2.8 -2.8 -1.1 2.8 -1.1 z" fill="#f6c453" opacity=".92"/>
  <circle cx="12" cy="56" r="1.2" fill="#5eead4" opacity=".8"/>
  <path d="M12 48 q9 3 20 0" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;
