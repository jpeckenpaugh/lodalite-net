// Mahjong Solitaire artwork — stacked ivory dragon tiles with a teal/gold
// turtle-shell motif on the Lodalite dark palette. Inline SVG only, no
// external assets. Gradient ids are prefixed ms-art- / ms-mini-.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ms-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="ms-art-glow" cx="50%" cy="40%" r="60%">
      <stop offset="0" stop-color="rgba(94,234,212,.34)"/>
      <stop offset="0.6" stop-color="rgba(94,234,212,.06)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="ms-art-tile" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="0.55" stop-color="#f5ecd5"/>
      <stop offset="1" stop-color="#e2d3ad"/>
    </linearGradient>
    <linearGradient id="ms-art-tile-back" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#e9e0c7"/>
      <stop offset="1" stop-color="#c6b68f"/>
    </linearGradient>
    <linearGradient id="ms-art-red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f87171"/>
      <stop offset="0.5" stop-color="#c62828"/>
      <stop offset="1" stop-color="#7f1d1d"/>
    </linearGradient>
    <linearGradient id="ms-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="ms-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b5fff5"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#ms-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#ms-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="url(#ms-art-gold)" stroke-width="1.8" opacity="0.72"/>

  <!-- Turtle shell emblem peeking behind the stack -->
  <g opacity="0.9">
    <ellipse cx="67" cy="68" rx="17" ry="12" fill="#0b3b3b" stroke="url(#ms-art-teal)" stroke-width="1.6"/>
    <path d="M56 68h22M67 56v24M60 59l14 18M74 59L60 77" fill="none" stroke="url(#ms-art-teal)" stroke-width="1.1" opacity="0.7"/>
    <circle cx="50" cy="72" r="2.6" fill="url(#ms-art-teal)"/>
    <circle cx="85" cy="70" r="2.3" fill="url(#ms-art-teal)"/>
    <circle cx="52" cy="62" r="2" fill="url(#ms-art-teal)"/>
  </g>

  <!-- Stacked tile back / middle / front -->
  <g>
    <rect x="50" y="15" width="27" height="35" rx="4" fill="#8d7c56" opacity="0.7"/>
    <rect x="48" y="12" width="27" height="35" rx="4" fill="url(#ms-art-tile-back)" stroke="#b7a373" stroke-width="1.2"/>
    <rect x="52" y="16" width="19" height="27" rx="2.5" fill="none" stroke="#a89465" stroke-width="1" opacity="0.6"/>

    <rect x="33" y="24" width="31" height="39" rx="4.5" fill="#8d7c56" opacity="0.75"/>
    <rect x="31" y="21" width="31" height="39" rx="4.5" fill="url(#ms-art-tile)" stroke="#b7a373" stroke-width="1.3"/>
    <rect x="35" y="25" width="23" height="31" rx="3" fill="none" stroke="#a89465" stroke-width="1" opacity="0.6"/>
    <circle cx="46.5" cy="40.5" r="7" fill="none" stroke="url(#ms-art-teal)" stroke-width="1.6" opacity="0.75"/>

    <rect x="17" y="37" width="38" height="45" rx="5" fill="#8d7c56"/>
    <rect x="14" y="33" width="38" height="45" rx="5" fill="url(#ms-art-tile)" stroke="url(#ms-art-gold)" stroke-width="1.8"/>
    <rect x="18.5" y="37.5" width="29" height="36" rx="3.5" fill="none" stroke="#b7a373" stroke-width="1.1" opacity="0.75"/>
    <text x="33" y="63" text-anchor="middle" font-family="'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',ui-sans-serif,sans-serif" font-size="27" font-weight="800" fill="url(#ms-art-red)">中</text>
    <circle cx="23" cy="43" r="1.8" fill="url(#ms-art-teal)"/>
    <circle cx="43" cy="43" r="1.8" fill="url(#ms-art-teal)"/>
  </g>

  <!-- Tiny free-tile sparkle -->
  <g fill="url(#ms-art-gold)">
    <path d="M80 24l1.6 4.2L86 30l-4.4 1.8L80 36l-1.6-4.2L74 30l4.4-1.8z"/>
    <circle cx="70" cy="43" r="1.4" opacity="0.8"/>
    <circle cx="88" cy="42" r="1.1" opacity="0.7"/>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ms-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.6" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="ms-mini-glow" cx="50%" cy="42%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.36)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="ms-mini-tile" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="0.55" stop-color="#f5ecd5"/>
      <stop offset="1" stop-color="#e2d3ad"/>
    </linearGradient>
    <linearGradient id="ms-mini-red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f87171"/>
      <stop offset="0.5" stop-color="#c62828"/>
      <stop offset="1" stop-color="#7f1d1d"/>
    </linearGradient>
    <linearGradient id="ms-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#ms-mini-bg)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#ms-mini-glow)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="none" stroke="url(#ms-mini-gold)" stroke-width="1.5" opacity="0.75"/>

  <!-- Back and middle stacked tiles -->
  <rect x="34" y="12" width="17" height="24" rx="3" fill="#cbbd99" stroke="#a89465" stroke-width="1"/>
  <rect x="23" y="18" width="20" height="27" rx="3.5" fill="#e9e0c7" stroke="#b7a373" stroke-width="1.1"/>

  <!-- Front tile -->
  <rect x="12" y="25" width="29" height="34" rx="4.5" fill="#8d7c56"/>
  <rect x="9.5" y="21.5" width="29" height="34" rx="4.5" fill="url(#ms-mini-tile)" stroke="url(#ms-mini-gold)" stroke-width="1.6"/>
  <rect x="13.5" y="25.5" width="21" height="26" rx="3" fill="none" stroke="#b7a373" stroke-width="1" opacity="0.75"/>
  <text x="24" y="44.5" text-anchor="middle" font-family="'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',ui-sans-serif,sans-serif" font-size="19" font-weight="800" fill="url(#ms-mini-red)">中</text>

  <!-- Free tile sparkle -->
  <path d="M50 31l1.2 3.1 3.1 1.2-3.1 1.2L50 39.6l-1.2-3.1-3.1-1.2 3.1-1.2z" fill="url(#ms-mini-gold)"/>
  <circle cx="47" cy="47" r="1.5" fill="#5eead4"/>
  <circle cx="42" cy="15" r="1.2" fill="#5eead4" opacity="0.8"/>
</svg>`;

export default { art, mini };
