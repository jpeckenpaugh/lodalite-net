// Hex artwork — Lodalite dark/teal/gold palette. `art` is a 5x5 rhombus of
// pointy-top hex tiles with a gold top-to-bottom connection and teal stones;
// `mini` is a compact 4x4 variation.

const SQRT3 = Math.sqrt(3);

function num(value) {
  return Number(value.toFixed(2));
}

function hexPoints(cx, cy, size) {
  const pts = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((60 * i - 90) * Math.PI) / 180;
    pts.push(`${num(cx + Math.cos(angle) * size)},${num(cy + Math.sin(angle) * size)}`);
  }
  return pts.join(' ');
}

function gridGeometry(rows, cols, size, cx, cy) {
  const dx = SQRT3 * size;
  const dy = 1.5 * size;
  const startX = cx - (((cols - 1) + 0.5 * (rows - 1)) * dx) / 2;
  const startY = cy - ((rows - 1) * dy) / 2;
  return {
    dx,
    dy,
    point(r, c) {
      return [startX + (c + 0.5 * r) * dx, startY + r * dy];
    }
  };
}

function tileSvg(geom, rows, cols, size, prefix) {
  let out = '';
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const [cx, cy] = geom.point(r, c);
      const fill = (r + c) % 2 === 0 ? `url(#${prefix}-tile-a)` : `url(#${prefix}-tile-b)`;
      out += `<polygon points="${hexPoints(cx, cy, size * 0.97)}" fill="${fill}" stroke="rgba(160,190,255,.2)" stroke-width="0.5"/>`;
    }
  }
  return out;
}

function stoneSvg(geom, size, cells, seat, prefix) {
  const fill = seat === 0 ? `url(#${prefix}-gold)` : `url(#${prefix}-teal)`;
  return cells
    .map(([r, c]) => {
      const [cx, cy] = geom.point(r, c);
      return `<g>
        <polygon points="${hexPoints(cx, cy + size * 0.08, size * 0.72)}" fill="rgba(2,6,16,.45)"/>
        <polygon points="${hexPoints(cx, cy, size * 0.72)}" fill="${fill}" stroke="${seat === 0 ? '#ffe9a8' : '#b8fff4'}" stroke-width="0.55" stroke-opacity="0.75"/>
      </g>`;
    })
    .join('');
}

function pathSvg(geom, path) {
  const points = path.map(([r, c]) => {
    const [cx, cy] = geom.point(r, c);
    return `${num(cx)},${num(cy)}`;
  });
  return `<polyline points="${points.join(' ')}" fill="none" stroke="rgba(255,233,168,.28)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="${points.join(' ')}" fill="none" stroke="#ffe9a8" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>`;
}

const ART_ROWS = 5;
const ART_COLS = 5;
const ART_SIZE = 6;
const artGeom = gridGeometry(ART_ROWS, ART_COLS, ART_SIZE, 48, 48);
const artGoldPath = [
  [0, 2],
  [1, 2],
  [2, 1],
  [3, 1],
  [4, 1]
];
const artTealStones = [
  [0, 0],
  [1, 0],
  [1, 1],
  [2, 4],
  [3, 4],
  [4, 4]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hx-art-panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1b3550"/>
      <stop offset="0.52" stop-color="#102538"/>
      <stop offset="1" stop-color="#07121f"/>
    </linearGradient>
    <linearGradient id="hx-art-tile-a" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1e4560"/>
      <stop offset="1" stop-color="#0e2538"/>
    </linearGradient>
    <linearGradient id="hx-art-tile-b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#183a54"/>
      <stop offset="1" stop-color="#0b1e30"/>
    </linearGradient>
    <radialGradient id="hx-art-gold" cx="35%" cy="28%" r="78%">
      <stop offset="0" stop-color="#fff2c4"/>
      <stop offset="0.48" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a6a10"/>
    </radialGradient>
    <radialGradient id="hx-art-teal" cx="35%" cy="28%" r="78%">
      <stop offset="0" stop-color="#c8fff7"/>
      <stop offset="0.48" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b6b66"/>
    </radialGradient>
    <clipPath id="hx-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#hx-art-panel)"/>
  <g clip-path="url(#hx-art-clip)">
    <rect x="28" y="11" width="40" height="2.6" rx="1.3" fill="#f6c453" opacity="0.9"/>
    <rect x="28" y="82.4" width="40" height="2.6" rx="1.3" fill="#f6c453" opacity="0.9"/>
    <rect x="10.6" y="34" width="2.6" height="30" rx="1.3" fill="#2dd4bf" opacity="0.9"/>
    <rect x="82.8" y="34" width="2.6" height="30" rx="1.3" fill="#2dd4bf" opacity="0.9"/>
    ${tileSvg(artGeom, ART_ROWS, ART_COLS, ART_SIZE, 'hx-art')}
    ${pathSvg(artGeom, artGoldPath)}
    ${stoneSvg(artGeom, ART_SIZE, artTealStones, 1, 'hx-art')}
    ${stoneSvg(artGeom, ART_SIZE, artGoldPath, 0, 'hx-art')}
    <rect x="8" y="8" width="80" height="80" fill="none" stroke="rgba(94,234,212,.16)" stroke-width="1"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.46)" stroke-width="1.8"/>
  <path d="M20 14h56" stroke="rgba(255,255,255,.16)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const MINI_ROWS = 4;
const MINI_COLS = 4;
const MINI_SIZE = 4.6;
const miniGeom = gridGeometry(MINI_ROWS, MINI_COLS, MINI_SIZE, 32, 32);
const miniGoldPath = [
  [0, 1],
  [1, 1],
  [2, 0],
  [3, 0]
];
const miniTealStones = [
  [0, 0],
  [1, 0],
  [2, 2],
  [3, 2],
  [3, 3]
];

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hx-mini-panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1c3a55"/>
      <stop offset="0.55" stop-color="#102538"/>
      <stop offset="1" stop-color="#07121f"/>
    </linearGradient>
    <linearGradient id="hx-mini-tile-a" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1e4560"/>
      <stop offset="1" stop-color="#0e2538"/>
    </linearGradient>
    <linearGradient id="hx-mini-tile-b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#183a54"/>
      <stop offset="1" stop-color="#0b1e30"/>
    </linearGradient>
    <radialGradient id="hx-mini-gold" cx="35%" cy="28%" r="78%">
      <stop offset="0" stop-color="#fff2c4"/>
      <stop offset="0.48" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a6a10"/>
    </radialGradient>
    <radialGradient id="hx-mini-teal" cx="35%" cy="28%" r="78%">
      <stop offset="0" stop-color="#c8fff7"/>
      <stop offset="0.48" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b6b66"/>
    </radialGradient>
    <clipPath id="hx-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#hx-mini-panel)"/>
  <g clip-path="url(#hx-mini-clip)">
    <rect x="20" y="9" width="24" height="2.2" rx="1.1" fill="#f6c453" opacity="0.9"/>
    <rect x="20" y="52.8" width="24" height="2.2" rx="1.1" fill="#f6c453" opacity="0.9"/>
    <rect x="9" y="24" width="2.2" height="16" rx="1.1" fill="#2dd4bf" opacity="0.9"/>
    <rect x="52.8" y="24" width="2.2" height="16" rx="1.1" fill="#2dd4bf" opacity="0.9"/>
    ${tileSvg(miniGeom, MINI_ROWS, MINI_COLS, MINI_SIZE, 'hx-mini')}
    ${pathSvg(miniGeom, miniGoldPath)}
    ${stoneSvg(miniGeom, MINI_SIZE, miniTealStones, 1, 'hx-mini')}
    ${stoneSvg(miniGeom, MINI_SIZE, miniGoldPath, 0, 'hx-mini')}
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;

export default { art, mini };
