// Gomoku artwork — Lodalite dark/teal/gold palette with a winning five line.

function gridLines(origin, size, n) {
  const step = size / (n - 1);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const p = origin + i * step;
    out += `<line x1="${origin}" y1="${p}" x2="${origin + size}" y2="${p}" stroke="rgba(236,219,170,.42)" stroke-width="1"/>`;
    out += `<line x1="${p}" y1="${origin}" x2="${p}" y2="${origin + size}" stroke="rgba(236,219,170,.42)" stroke-width="1"/>`;
  }
  return out;
}

function stone(cx, cy, r, seat, idPrefix) {
  const fill = seat === 0 ? `url(#${idPrefix}-dark)` : `url(#${idPrefix}-light)`;
  const stroke = seat === 0 ? '#f6c453' : '#5eead4';
  return `<g>
    <circle cx="${cx}" cy="${cy + r * 0.28}" r="${r}" fill="rgba(2,6,16,.4)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${r * 0.16}"/>
    <circle cx="${cx - r * 0.3}" cy="${cy - r * 0.32}" r="${r * 0.28}" fill="rgba(255,255,255,${seat === 0 ? 0.22 : 0.58})"/>
  </g>`;
}

function gridCells(origin, size, n, cells, r, idPrefix) {
  const step = size / (n - 1);
  return cells
    .map(([row, col, seat]) => stone(origin + col * step, origin + row * step, r, seat, idPrefix))
    .join('');
}

const artStones = [
  [4, 2, 0],
  [5, 3, 1],
  [4, 3, 0],
  [6, 4, 1],
  [4, 4, 0],
  [5, 5, 1],
  [4, 5, 0],
  [6, 6, 1],
  [4, 6, 0],
  [6, 3, 1],
  [3, 4, 1],
  [5, 6, 1],
  [3, 6, 0]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="gm-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e5250"/>
      <stop offset="0.55" stop-color="#14353d"/>
      <stop offset="1" stop-color="#0a2029"/>
    </linearGradient>
    <radialGradient id="gm-art-dark" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#4b5878"/>
      <stop offset="0.5" stop-color="#1a2136"/>
      <stop offset="1" stop-color="#05080f"/>
    </radialGradient>
    <radialGradient id="gm-art-light" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.62" stop-color="#eef3fc"/>
      <stop offset="1" stop-color="#b9c8e4"/>
    </radialGradient>
    <clipPath id="gm-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#gm-art-board)"/>
  <g clip-path="url(#gm-art-clip)">
    ${gridLines(18, 60, 9)}
    <circle cx="48" cy="48" r="1.5" fill="rgba(246,196,83,.75)"/>
    <line x1="30" y1="33" x2="66" y2="33" stroke="rgba(246,196,83,.85)" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>
    ${gridCells(18, 60, 9, artStones, 4.1, 'gm-art')}
    <rect x="8" y="8" width="80" height="80" fill="none" stroke="rgba(94,234,212,.2)" stroke-width="1"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.48)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const miniStones = [
  [2, 1, 0],
  [3, 2, 1],
  [2, 2, 0],
  [3, 3, 1],
  [2, 3, 0],
  [1, 3, 1],
  [2, 4, 0],
  [3, 1, 1],
  [1, 1, 1],
  [2, 5, 0],
  [3, 4, 1],
  [1, 4, 0]
];

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="gm-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#20595a"/>
      <stop offset="1" stop-color="#0a2029"/>
    </linearGradient>
    <radialGradient id="gm-mini-dark" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#4b5878"/>
      <stop offset="1" stop-color="#05080f"/>
    </radialGradient>
    <radialGradient id="gm-mini-light" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#b9c8e4"/>
    </radialGradient>
    <clipPath id="gm-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#gm-mini-board)"/>
  <g clip-path="url(#gm-mini-clip)">
    ${gridLines(14, 36, 7)}
    <line x1="11" y1="26" x2="51" y2="26" stroke="rgba(246,196,83,.85)" stroke-width="2" stroke-linecap="round" opacity="0.75"/>
    ${gridCells(14, 36, 7, miniStones, 3.1, 'gm-mini')}
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
