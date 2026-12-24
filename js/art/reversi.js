// Reversi artwork — Lodalite dark/teal/gold palette with obsidian and pearl discs.

function boardSquares(origin, size, sizeN, idPrefix) {
  const cell = size / sizeN;
  let out = '';
  for (let r = 0; r < sizeN; r += 1) {
    for (let c = 0; c < sizeN; c += 1) {
      const x = origin + c * cell;
      const y = origin + r * cell;
      const light = (r + c) % 2 === 0;
      out += `<rect x="${x}" y="${y}" width="${cell + 0.06}" height="${cell + 0.06}" fill="${light ? '#1f6a5c' : '#174f45'}"/>`;
    }
  }
  return out;
}

function artDisc(cx, cy, radius, seat, idPrefix) {
  const fill = seat === 0 ? `url(#${idPrefix}-dark)` : `url(#${idPrefix}-light)`;
  const stroke = seat === 0 ? '#f6c453' : '#5eead4';
  return `<g>
    <ellipse cx="${cx}" cy="${cy + radius * 0.42}" rx="${radius * 0.92}" ry="${radius * 0.38}" fill="rgba(2,6,16,.45)"/>
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${radius * 0.12}"/>
    <circle cx="${cx - radius * 0.28}" cy="${cy - radius * 0.3}" r="${radius * 0.32}" fill="rgba(255,255,255,${seat === 0 ? 0.22 : 0.55})"/>
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.72}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="${radius * 0.08}"/>
  </g>`;
}

const cellsArt = [
  [3, 3, 0],
  [4, 4, 0],
  [3, 4, 1],
  [4, 3, 1],
  [2, 3, 1],
  [5, 4, 0],
  [3, 2, 0],
  [4, 5, 1]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="rv-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15574d"/>
      <stop offset="1" stop-color="#0a2630"/>
    </linearGradient>
    <radialGradient id="rv-art-dark" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#3a4666"/>
      <stop offset="0.55" stop-color="#161d33"/>
      <stop offset="1" stop-color="#080c18"/>
    </radialGradient>
    <radialGradient id="rv-art-light" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.65" stop-color="#e7eefc"/>
      <stop offset="1" stop-color="#b8c6e6"/>
    </radialGradient>
    <clipPath id="rv-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#rv-art-board)"/>
  <g clip-path="url(#rv-art-clip)">
    ${boardSquares(8, 80, 6, 'rv-art')}
    <rect x="8" y="8" width="80" height="80" fill="none" stroke="rgba(94,234,212,.22)" stroke-width="1"/>
    <rect x="34.5" y="34.5" width="27" height="27" rx="3" fill="none" stroke="rgba(246,196,83,.4)" stroke-width="1.2"/>
    ${cellsArt
      .map(([r, c, seat]) => artDisc(8 + c * (80 / 6) + 80 / 12, 8 + r * (80 / 6) + 80 / 12, 80 / 17, seat, 'rv-art'))
      .join('')}
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="rv-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6157"/>
      <stop offset="1" stop-color="#0a2630"/>
    </linearGradient>
    <radialGradient id="rv-mini-dark" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#3a4666"/>
      <stop offset="1" stop-color="#080c18"/>
    </radialGradient>
    <radialGradient id="rv-mini-light" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#b8c6e6"/>
    </radialGradient>
    <clipPath id="rv-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#rv-mini-board)"/>
  <g clip-path="url(#rv-mini-clip)">
    ${boardSquares(6, 52, 4, 'rv-mini')}
    ${artDisc(6 + 1.5 * 13, 6 + 1.5 * 13, 4.4, 0, 'rv-mini')}
    ${artDisc(6 + 2.5 * 13, 6 + 2.5 * 13, 4.4, 0, 'rv-mini')}
    ${artDisc(6 + 2.5 * 13, 6 + 1.5 * 13, 4.4, 1, 'rv-mini')}
    ${artDisc(6 + 1.5 * 13, 6 + 2.5 * 13, 4.4, 1, 'rv-mini')}
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
