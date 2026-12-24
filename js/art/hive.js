// Hive artwork — inline SVG strings, Lodalite dark/teal/gold gem palette.
// Motif: a honeycomb cluster with a gold Queen tile, a teal tile and a small
// bee hovering above the hive.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hv-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#143442"/>
      <stop offset="0.55" stop-color="#0a1b26"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <linearGradient id="hv-art-gold" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fff6d8"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a620c"/>
    </linearGradient>
    <linearGradient id="hv-art-teal" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#dcfffa"/>
      <stop offset="0.45" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0c6b63"/>
    </linearGradient>
    <radialGradient id="hv-art-glow" cx="50%" cy="52%" r="55%">
      <stop offset="0" stop-color="#f6c453" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#061119" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#hv-art-bg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.24"/>
  <circle cx="48" cy="50" r="38" fill="url(#hv-art-glow)"/>
  <g stroke="#5eead4" stroke-opacity="0.28" stroke-width="1.1" fill="#0d2631" fill-opacity="0.85">
    <polygon points="48,30.5 58.45,36.5 58.45,48.5 48,54.5 37.55,48.5 37.55,36.5"/>
    <polygon points="27.1,44 37.55,50 37.55,62 27.1,68 16.65,62 16.65,50"/>
    <polygon points="68.9,44 79.35,50 79.35,62 68.9,68 58.45,62 58.45,50"/>
    <polygon points="68.9,62 79.35,68 79.35,80 68.9,86 58.45,80 58.45,68"/>
  </g>
  <g transform="translate(48 50)">
    <polygon points="0,-12.6 10.91,-6.3 10.91,6.3 0,12.6 -10.91,6.3 -10.91,-6.3" fill="url(#hv-art-gold)" stroke="#fff6d8" stroke-width="1.2" stroke-linejoin="round"/>
    <polygon points="0,-9.4 8.14,-4.7 8.14,4.7 0,9.4 -8.14,4.7 -8.14,-4.7" fill="none" stroke="#7a4c08" stroke-opacity="0.55" stroke-width="1"/>
    <path d="M-5.4 4.2 L-6.2 -3.2 L-2.6 0.2 L0 -5.4 L2.6 0.2 L6.2 -3.2 L5.4 4.2 Z" fill="#2a1803" stroke="#fff3cf" stroke-width="0.7" stroke-linejoin="round"/>
    <circle cx="-2.2" cy="1.8" r="0.9" fill="#ffe6a3"/>
    <circle cx="2.2" cy="1.8" r="0.9" fill="#ffe6a3"/>
  </g>
  <g transform="translate(68.9 81.5)">
    <polygon points="0,-10.2 8.83,-5.1 8.83,5.1 0,10.2 -8.83,5.1 -8.83,-5.1" fill="url(#hv-art-teal)" stroke="#dcfffa" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M0 -5.2 V5.2 M-4.5 -2.6 L4.5 2.6 M-4.5 2.6 L4.5 -2.6" stroke="#06252a" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="1.9" fill="#06252a"/>
  </g>
  <g transform="translate(68.9 48.5)">
    <polygon points="0,-10.2 8.83,-5.1 8.83,5.1 0,10.2 -8.83,5.1 -8.83,-5.1" fill="#10333d" stroke="#5eead4" stroke-opacity="0.6" stroke-width="1"/>
    <path d="M-3.6 -3.4 H3.6 M-3.6 0 H3.6 M-3.6 3.4 H3.6" stroke="#f6c453" stroke-opacity="0.72" stroke-width="1.2" stroke-linecap="round"/>
  </g>
  <g transform="translate(25 30)">
    <ellipse cx="-3.2" cy="-4.4" rx="4.6" ry="2.6" transform="rotate(-28 -3.2 -4.4)" fill="#b6fff3" fill-opacity="0.42" stroke="#7df3e1" stroke-opacity="0.7" stroke-width="0.7"/>
    <ellipse cx="3.2" cy="-4.4" rx="4.6" ry="2.6" transform="rotate(28 3.2 -4.4)" fill="#b6fff3" fill-opacity="0.42" stroke="#7df3e1" stroke-opacity="0.7" stroke-width="0.7"/>
    <ellipse cx="0" cy="0" rx="4.8" ry="6.2" fill="url(#hv-art-gold)" stroke="#fff3cf" stroke-width="0.8"/>
    <path d="M-4.4 -1.4 H4.4 M-4.6 1.2 H4.6" stroke="#3a2304" stroke-width="1.1" stroke-linecap="round"/>
    <circle cx="0" cy="-6.4" r="2.1" fill="#1b1204"/>
    <path d="M-1 -8 L-2.4 -10.6 M1 -8 L2.4 -10.6" stroke="#ffe6a3" stroke-width="0.8" stroke-linecap="round"/>
  </g>
  <path d="M18 11 H78" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hv-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#143442"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <linearGradient id="hv-mini-gold" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fff6d8"/>
      <stop offset="0.48" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a620c"/>
    </linearGradient>
    <linearGradient id="hv-mini-teal" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#dcfffa"/>
      <stop offset="0.48" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0c6b63"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#hv-mini-bg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <g stroke="#5eead4" stroke-opacity="0.32" stroke-width="0.9" fill="#0d2631" fill-opacity="0.85">
    <polygon points="32,17 40.8,22 40.8,32 32,37 23.2,32 23.2,22"/>
    <polygon points="14.4,27 23.2,32 23.2,42 14.4,47 5.6,42 5.6,32"/>
    <polygon points="49.6,27 58.4,32 58.4,42 49.6,47 40.8,42 40.8,32"/>
  </g>
  <g transform="translate(32 39)">
    <polygon points="0,-12 10.39,-6 10.39,6 0,12 -10.39,6 -10.39,-6" fill="url(#hv-mini-gold)" stroke="#fff6d8" stroke-width="1.1" stroke-linejoin="round"/>
    <polygon points="0,-8.9 7.71,-4.45 7.71,4.45 0,8.9 -7.71,4.45 -7.71,-4.45" fill="none" stroke="#7a4c08" stroke-opacity="0.55" stroke-width="0.9"/>
    <path d="M-5 4 L-5.8 -3 L-2.4 0.2 L0 -5 L2.4 0.2 L5.8 -3 L5 4 Z" fill="#2a1803" stroke="#fff3cf" stroke-width="0.65" stroke-linejoin="round"/>
  </g>
  <g transform="translate(49.6 39.5)">
    <polygon points="0,-9.4 8.14,-4.7 8.14,4.7 0,9.4 -8.14,4.7 -8.14,-4.7" fill="url(#hv-mini-teal)" stroke="#dcfffa" stroke-width="0.9" stroke-linejoin="round"/>
    <path d="M0 -4.4 V4.4 M-3.8 -2.2 L3.8 2.2 M-3.8 2.2 L3.8 -2.2" stroke="#06252a" stroke-width="1.15" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="1.5" fill="#06252a"/>
  </g>
  <g transform="translate(48 15)">
    <ellipse cx="-2.4" cy="-3.2" rx="3.4" ry="1.9" transform="rotate(-28 -2.4 -3.2)" fill="#b6fff3" fill-opacity="0.45" stroke="#7df3e1" stroke-opacity="0.7" stroke-width="0.5"/>
    <ellipse cx="2.4" cy="-3.2" rx="3.4" ry="1.9" transform="rotate(28 2.4 -3.2)" fill="#b6fff3" fill-opacity="0.45" stroke="#7df3e1" stroke-opacity="0.7" stroke-width="0.5"/>
    <ellipse cx="0" cy="0" rx="3.6" ry="4.7" fill="url(#hv-mini-gold)" stroke="#fff3cf" stroke-width="0.6"/>
    <path d="M-3.3 -1 H3.3 M-3.4 0.9 H3.4" stroke="#3a2304" stroke-width="0.8" stroke-linecap="round"/>
    <circle cx="0" cy="-4.9" r="1.6" fill="#1b1204"/>
  </g>
</svg>`;

export default { art, mini };
