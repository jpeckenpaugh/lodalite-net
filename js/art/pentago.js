// Pentago artwork — Lodalite dark/teal/gold palette: a 6x6 board split into
// four 3x3 quadrants, gold/teal marbles with a five-in-a-row and a rotation
// arrow around the top-right quadrant.

function f(n) {
  return Number(n.toFixed(2));
}

function boardGrid(origin, size, n) {
  const step = size / n;
  let out = '';
  for (let i = 1; i < n; i += 1) {
    const p = f(origin + i * step);
    const isMid = i === n / 2;
    const stroke = isMid ? 'rgba(246,196,83,.72)' : 'rgba(236,219,170,.28)';
    const width = isMid ? 1.5 : 0.7;
    out += `<line x1="${f(origin)}" y1="${p}" x2="${f(origin + size)}" y2="${p}" stroke="${stroke}" stroke-width="${width}"/>`;
    out += `<line x1="${p}" y1="${f(origin)}" x2="${p}" y2="${f(origin + size)}" stroke="${stroke}" stroke-width="${width}"/>`;
  }
  return out;
}

function marble(cx, cy, r, seat, prefix) {
  const fill = seat === 0 ? `url(#${prefix}-gold)` : `url(#${prefix}-teal)`;
  const stroke = seat === 0 ? 'rgba(255,238,190,.75)' : 'rgba(190,255,246,.7)';
  return `<g>
    <circle cx="${f(cx)}" cy="${f(cy + r * 0.3)}" r="${f(r)}" fill="rgba(2,6,16,.42)"/>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${f(r * 0.16)}"/>
    <circle cx="${f(cx - r * 0.3)}" cy="${f(cy - r * 0.32)}" r="${f(r * 0.28)}" fill="rgba(255,255,255,.55)"/>
  </g>`;
}

function stones(origin, size, stonesList, r, prefix) {
  const step = size / 6;
  return stonesList
    .map(([row, col, seat]) =>
      marble(origin + (col + 0.5) * step, origin + (row + 0.5) * step, r, seat, prefix)
    )
    .join('');
}

function rotationArrow(cx, cy, radius) {
  const start = (-55 * Math.PI) / 180;
  const end = (205 * Math.PI) / 180;
  const x1 = f(cx + radius * Math.cos(start));
  const y1 = f(cy + radius * Math.sin(start));
  const x2 = f(cx + radius * Math.cos(end));
  const y2 = f(cy + radius * Math.sin(end));
  // Tangent at the end of a clockwise (increasing-angle) arc.
  const tx = -Math.sin(end);
  const ty = Math.cos(end);
  const nx = Math.cos(end);
  const ny = Math.sin(end);
  const tipX = f(cx + (radius + 1.4) * Math.cos(end) + tx * 2.2);
  const tipY = f(cy + (radius + 1.4) * Math.sin(end) + ty * 2.2);
  const base1X = f(cx + (radius - 1.2) * nx - tx * 1.2);
  const base1Y = f(cy + (radius - 1.2) * ny - ty * 1.2);
  const base2X = f(cx + (radius + 1.4) * nx + tx * 0.4);
  const base2Y = f(cy + (radius + 1.4) * ny + ty * 0.4);
  return `<g>
    <path d="M ${x1} ${y1} A ${f(radius)} ${f(radius)} 0 1 1 ${x2} ${y2}" fill="none" stroke="rgba(246,196,83,.92)" stroke-width="2.1" stroke-linecap="round"/>
    <polygon points="${tipX},${tipY} ${base1X},${base1Y} ${base2X},${base2Y}" fill="rgba(246,196,83,.95)"/>
  </g>`;
}

const artStones = [
  [4, 0, 0],
  [4, 1, 0],
  [4, 2, 0],
  [4, 3, 0],
  [4, 4, 0],
  [0, 0, 1],
  [1, 1, 1],
  [2, 2, 1],
  [3, 3, 1],
  [0, 4, 1],
  [1, 4, 1],
  [2, 4, 1],
  [5, 1, 1],
  [5, 2, 0],
  [3, 5, 1],
  [2, 5, 0],
  [1, 2, 1],
  [0, 3, 0]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="pg-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e5250"/>
      <stop offset="0.55" stop-color="#14353d"/>
      <stop offset="1" stop-color="#0a2029"/>
    </linearGradient>
    <radialGradient id="pg-art-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.4" stop-color="#f6c453"/>
      <stop offset="0.8" stop-color="#b47a1c"/>
      <stop offset="1" stop-color="#6d450c"/>
    </radialGradient>
    <radialGradient id="pg-art-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#d9fff8"/>
      <stop offset="0.4" stop-color="#5eead4"/>
      <stop offset="0.8" stop-color="#1a9c94"/>
      <stop offset="1" stop-color="#0b4f52"/>
    </radialGradient>
    <clipPath id="pg-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#pg-art-board)"/>
  <g clip-path="url(#pg-art-clip)">
    ${boardGrid(16, 64, 6)}
    <line x1="21.33" y1="58.67" x2="69.33" y2="58.67" stroke="rgba(246,196,83,.55)" stroke-width="2.2" stroke-linecap="round" opacity="0.55"/>
    ${stones(16, 64, artStones, 3.7, 'pg-art')}
    ${rotationArrow(69.33, 32, 13.5)}
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.48)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const miniStones = [
  [3, 0, 0],
  [3, 1, 0],
  [3, 2, 0],
  [3, 3, 0],
  [3, 4, 0],
  [0, 0, 1],
  [1, 1, 1],
  [2, 2, 1],
  [0, 4, 1],
  [1, 4, 1],
  [2, 4, 1],
  [4, 5, 1],
  [5, 1, 0],
  [1, 2, 1],
  [0, 3, 0]
];

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="pg-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#20595a"/>
      <stop offset="1" stop-color="#0a2029"/>
    </linearGradient>
    <radialGradient id="pg-mini-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#8a5a12"/>
    </radialGradient>
    <radialGradient id="pg-mini-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#d9fff8"/>
      <stop offset="0.45" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0b4f52"/>
    </radialGradient>
    <clipPath id="pg-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#pg-mini-board)"/>
  <g clip-path="url(#pg-mini-clip)">
    ${boardGrid(12, 40, 6)}
    <line x1="15.33" y1="38.67" x2="45.33" y2="38.67" stroke="rgba(246,196,83,.55)" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
    ${stones(12, 40, miniStones, 2.35, 'pg-mini')}
    ${rotationArrow(45.33, 22, 8.4)}
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
