// 2048 artwork — Lodalite dark/teal/gold palette: a 4x4 sliding tile board
// with warm numbered tiles, a glowing gold 2048 tile and teal accents.
// Inline SVG only (no external assets). Gradient ids are prefixed nf-art- /
// nf-mini- to avoid page clashes.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="nf-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="nf-art-glow" cx="50%" cy="40%" r="58%">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.28"/>
      <stop offset="0.6" stop-color="#5eead4" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="nf-art-panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b2932"/>
      <stop offset="1" stop-color="#04141b"/>
    </linearGradient>
    <linearGradient id="nf-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="nf-art-warm" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6b27a"/>
      <stop offset="1" stop-color="#e07b45"/>
    </linearGradient>
    <linearGradient id="nf-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#nf-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#nf-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="#f6c453" stroke-opacity="0.5" stroke-width="1.8"/>

  <!-- Board frame -->
  <rect x="15" y="15" width="66" height="66" rx="8" fill="url(#nf-art-panel)" stroke="#5eead4" stroke-opacity="0.5" stroke-width="1.4"/>

  <!-- 4x4 cell wells -->
  <g fill="#0f3a42" fill-opacity="0.75">
    <rect x="19" y="19" width="13" height="13" rx="3"/>
    <rect x="35" y="19" width="13" height="13" rx="3"/>
    <rect x="51" y="19" width="13" height="13" rx="3"/>
    <rect x="67" y="19" width="10" height="13" rx="3"/>
    <rect x="19" y="35" width="13" height="13" rx="3"/>
    <rect x="35" y="35" width="13" height="13" rx="3"/>
    <rect x="51" y="35" width="13" height="13" rx="3"/>
    <rect x="19" y="51" width="13" height="13" rx="3"/>
    <rect x="35" y="51" width="13" height="13" rx="3"/>
    <rect x="51" y="51" width="13" height="13" rx="3"/>
    <rect x="19" y="67" width="13" height="10" rx="3"/>
    <rect x="35" y="67" width="13" height="10" rx="3"/>
  </g>

  <!-- Filled tiles -->
  <rect x="19" y="19" width="13" height="13" rx="3" fill="#e9dfd2"/>
  <text x="25.5" y="28.2" fill="#4a4034" font-family="ui-sans-serif, system-ui, sans-serif" font-size="7.2" font-weight="800" text-anchor="middle">2</text>

  <rect x="35" y="19" width="13" height="13" rx="3" fill="#ecdcc4"/>
  <text x="41.5" y="28.2" fill="#4a4034" font-family="ui-sans-serif, system-ui, sans-serif" font-size="7.2" font-weight="800" text-anchor="middle">4</text>

  <rect x="51" y="19" width="13" height="13" rx="3" fill="url(#nf-art-warm)"/>
  <text x="57.5" y="28.2" fill="#fffaf3" font-family="ui-sans-serif, system-ui, sans-serif" font-size="7.2" font-weight="800" text-anchor="middle">8</text>

  <rect x="19" y="35" width="13" height="13" rx="3" fill="#f08b53"/>
  <text x="25.5" y="44.2" fill="#fffaf3" font-family="ui-sans-serif, system-ui, sans-serif" font-size="6.2" font-weight="800" text-anchor="middle">16</text>

  <rect x="51" y="35" width="13" height="13" rx="3" fill="#e8693f"/>
  <text x="57.5" y="44.2" fill="#fffaf3" font-family="ui-sans-serif, system-ui, sans-serif" font-size="6.2" font-weight="800" text-anchor="middle">32</text>

  <rect x="19" y="51" width="13" height="13" rx="3" fill="url(#nf-art-teal)"/>
  <text x="25.5" y="60.2" fill="#e9fbf7" font-family="ui-sans-serif, system-ui, sans-serif" font-size="6.2" font-weight="800" text-anchor="middle">64</text>

  <rect x="51" y="51" width="13" height="13" rx="3" fill="#e6c35a"/>
  <text x="57.5" y="60.2" fill="#3d2e08" font-family="ui-sans-serif, system-ui, sans-serif" font-size="6.2" font-weight="800" text-anchor="middle">128</text>

  <!-- Hero 2048 tile -->
  <rect x="35" y="35" width="29" height="29" rx="5" fill="url(#nf-art-gold)" stroke="#fff4d0" stroke-opacity="0.7" stroke-width="1.2"/>
  <text x="49.5" y="50.8" fill="#352604" font-family="ui-sans-serif, system-ui, sans-serif" font-size="8.2" font-weight="900" text-anchor="middle">2048</text>
  <path d="M42 57.6h15" stroke="#352604" stroke-opacity="0.35" stroke-width="1.3" stroke-linecap="round"/>

  <!-- Slide arrows -->
  <g fill="#5eead4" fill-opacity="0.85">
    <path d="M23 73.5l3.2 3.2 3.2-3.2h-2.1v-3.3h-2.2v3.3z"/>
    <path d="M74.5 28l-3.2-3.2-3.2 3.2h2.1v3.3h2.2v-3.3z"/>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="nf-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#11524c"/>
      <stop offset="1" stop-color="#06161e"/>
    </linearGradient>
    <linearGradient id="nf-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="nf-mini-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>

  <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#nf-mini-bg)"/>
  <rect x="2" y="2" width="60" height="60" rx="14" fill="none" stroke="#f6c453" stroke-opacity="0.55" stroke-width="1.5"/>

  <!-- Stacked tiles suggesting a merge -->
  <rect x="10" y="12" width="19" height="19" rx="4" fill="#e9dfd2"/>
  <text x="19.5" y="25.4" fill="#4a4034" font-family="ui-sans-serif, system-ui, sans-serif" font-size="9.5" font-weight="900" text-anchor="middle">2</text>

  <rect x="35" y="12" width="19" height="19" rx="4" fill="url(#nf-mini-teal)"/>
  <text x="44.5" y="25.4" fill="#e9fbf7" font-family="ui-sans-serif, system-ui, sans-serif" font-size="9.5" font-weight="900" text-anchor="middle">4</text>

  <rect x="10" y="35" width="44" height="19" rx="5" fill="url(#nf-mini-gold)" stroke="#fff4d0" stroke-opacity="0.7" stroke-width="1.1"/>
  <text x="32" y="48.6" fill="#352604" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11.5" font-weight="900" text-anchor="middle">2048</text>

  <path d="M51 24.5h-5.2m2.4-2.4l-2.6 2.4 2.6 2.4" fill="none" stroke="#f6c453" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export default { art, mini };
