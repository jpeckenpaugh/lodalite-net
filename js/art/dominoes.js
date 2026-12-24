// Dominoes artwork — inline SVG, Lodalite dark/teal/gold palette.
// Theme: two ivory domino tiles ([3|5] over [2|1]) with teal pips and a gold
// gem on a deep teal felt stage.

const PIPS = {
  0: [],
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

function pipsSvg(cx, cy, halfW, halfH, value, radius, prefix) {
  const cols = [-1, 0, 1];
  const rows = [-1, 0, 1];
  const spreadX = halfW * 0.27;
  const spreadY = halfH * 0.5;
  let out = '';
  for (const index of PIPS[value] || []) {
    const col = cols[index % 3];
    const row = rows[Math.floor(index / 3)];
    const x = (cx + col * spreadX).toFixed(2);
    const y = (cy + row * spreadY).toFixed(2);
    out += `<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#${prefix}-pip)" stroke="rgba(4,20,26,.55)" stroke-width=".35"/>`;
  }
  return out;
}

function tileSvg(prefix, x, y, w, h, rotate, a, b) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfW = w / 2;
  const radius = Math.max(1.05, w * 0.032);
  return `<g transform="rotate(${rotate} ${cx} ${cy})">
    <rect x="${x + 1.2}" y="${y + 2.2}" width="${w}" height="${h}" rx="${h * 0.2}" fill="rgba(2,10,14,.45)"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.2}" fill="url(#${prefix}-paper)" stroke="rgba(255,255,255,.82)" stroke-width="0.8"/>
    <rect x="${x + 1.4}" y="${y + 1.4}" width="${w - 2.8}" height="${h - 2.8}" rx="${h * 0.15}" fill="none" stroke="rgba(18,46,56,.18)" stroke-width="0.6"/>
    <path d="M${cx} ${y + 1.8}V${y + h - 1.8}" stroke="${a === b ? 'rgba(198,146,28,.8)' : 'rgba(18,46,56,.42)'}" stroke-width="${a === b ? 1.4 : 0.75}"/>
    ${pipsSvg(x + halfW / 2, cy, halfW, h / 2, a, radius, prefix)}
    ${pipsSvg(x + halfW * 1.5, cy, halfW, h / 2, b, radius, prefix)}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.2}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="0.55"/>
  </g>`;
}

function gemSvg(prefix, cx, cy, r) {
  return `<g transform="rotate(45 ${cx} ${cy})">
    <rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" rx="${r * 0.3}" fill="url(#${prefix}-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.9"/>
    <rect x="${cx - r * 0.5}" y="${cy - r * 0.5}" width="${r}" height="${r}" rx="${r * 0.14}" fill="rgba(255,255,255,.24)"/>
  </g>`;
}

function defs(prefix, clipId) {
  return `<defs>
    <linearGradient id="${prefix}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155763"/>
      <stop offset="0.5" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="${prefix}-felt" cx="50%" cy="58%" r="64%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${prefix}-paper" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="0.62" stop-color="#f0ecdf"/>
      <stop offset="1" stop-color="#d8d1bd"/>
    </linearGradient>
    <radialGradient id="${prefix}-pip" cx="35%" cy="28%" r="78%">
      <stop offset="0" stop-color="#3d989c"/>
      <stop offset="0.55" stop-color="#11505a"/>
      <stop offset="1" stop-color="#082a33"/>
    </radialGradient>
    <linearGradient id="${prefix}-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    ${clipId ? `<clipPath id="${clipId}"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>` : ''}
  </defs>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  ${defs('dm-art', 'dm-art-clip')}
  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#dm-art-bg)"/>
  <g clip-path="url(#dm-art-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#dm-art-felt)"/>
    <ellipse cx="48" cy="77" rx="34" ry="8" fill="rgba(2,10,14,.45)"/>
    <path d="M14 30 C26 12, 49 9, 66 17" fill="none" stroke="rgba(246,196,83,.28)" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M22 82h52" stroke="rgba(94,234,212,.25)" stroke-width="1.2" stroke-linecap="round"/>
    ${tileSvg('dm-art', 11, 28, 45, 23, -9, 2, 1)}
    ${tileSvg('dm-art', 34, 35, 49, 25, 7, 3, 5)}
    ${gemSvg('dm-art', 75, 23, 8.5)}
    <path d="M14 20 l1.3 3.1 3.1 1.3 -3.1 1.3 -1.3 3.1 -1.3 -3.1 -3.1 -1.3 3.1 -1.3z" fill="#f6c453" opacity="0.9"/>
    <path d="M20 69 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1z" fill="#5eead4" opacity="0.85"/>
    <path d="M74 62 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#f6c453" opacity="0.72"/>
    <g fill="rgba(94,234,212,.5)">
      <circle cx="83" cy="41" r="1.2"/>
      <circle cx="18" cy="61" r="1"/>
    </g>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  ${defs('dm-mini', '')}
  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#dm-mini-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.2"/>
  <ellipse cx="32" cy="52" rx="22" ry="4.8" fill="rgba(2,10,14,.42)"/>
  ${tileSvg('dm-mini', 9, 21, 30, 15, -8, 2, 2)}
  ${tileSvg('dm-mini', 25, 27, 32, 16, 7, 6, 3)}
  ${gemSvg('dm-mini', 51, 17, 5.4)}
  <path d="M10 43 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4" opacity="0.85"/>
</svg>`;

export default { art, mini };
