// Chinese Checkers artwork — Lodalite dark/teal/gold palette with a six-point
// star board and teal/gold pegs racing toward opposite points.

function starPoints(cx, cy, outer, inner) {
  const pts = [];
  for (let i = 0; i < 12; i += 1) {
    const angle = (-90 + i * 30) * (Math.PI / 180);
    const radius = i % 2 === 0 ? outer : inner;
    pts.push(`${(cx + Math.cos(angle) * radius).toFixed(2)},${(cy + Math.sin(angle) * radius).toFixed(2)}`);
  }
  return pts.join(' ');
}

function peg(cx, cy, r, seat, idPrefix) {
  const isGold = seat === 1;
  const fill = isGold ? `url(#${idPrefix}-gold)` : `url(#${idPrefix}-teal)`;
  const stroke = isGold ? 'rgba(94,234,212,.55)' : 'rgba(246,196,83,.55)';
  return `<g>
    <circle cx="${cx}" cy="${cy + r * 0.3}" r="${r}" fill="rgba(2,6,16,.45)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${(r * 0.22).toFixed(2)}"/>
    <circle cx="${(cx - r * 0.3).toFixed(2)}" cy="${(cy - r * 0.34).toFixed(2)}" r="${(r * 0.28).toFixed(2)}" fill="rgba(255,255,255,.55)"/>
  </g>`;
}

const artPegs = [
  [48, 21, 1],
  [42.5, 26.5, 1],
  [53.5, 26.5, 1],
  [37, 32, 1],
  [48, 32, 1],
  [59, 32, 1],
  [44, 41, 0],
  [52, 41, 1],
  [48, 48, 0],
  [44, 55, 1],
  [52, 55, 0],
  [37, 64, 0],
  [48, 64, 0],
  [59, 64, 0],
  [42.5, 69.5, 0],
  [53.5, 69.5, 0],
  [48, 75, 0]
];

const miniPegs = [
  [32, 15.5, 1],
  [27.5, 20, 1],
  [36.5, 20, 1],
  [29, 43.5, 0],
  [34.5, 43.5, 0],
  [32, 48.5, 0]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cc-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1d4c4c"/>
      <stop offset="0.55" stop-color="#12313b"/>
      <stop offset="1" stop-color="#081922"/>
    </linearGradient>
    <linearGradient id="cc-art-star" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2f7770"/>
      <stop offset="0.5" stop-color="#184850"/>
      <stop offset="1" stop-color="#0b2630"/>
    </linearGradient>
    <radialGradient id="cc-art-glow" cx="50%" cy="44%" r="60%">
      <stop offset="0" stop-color="rgba(94,234,212,.34)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <radialGradient id="cc-art-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#b6fcf2"/>
      <stop offset="0.45" stop-color="#35c4b1"/>
      <stop offset="1" stop-color="#0a4b50"/>
    </radialGradient>
    <radialGradient id="cc-art-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff3c2"/>
      <stop offset="0.46" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#8f5710"/>
    </radialGradient>
    <clipPath id="cc-art-clip"><rect x="8" y="8" width="80" height="80" rx="17"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="17" fill="url(#cc-art-bg)"/>
  <g clip-path="url(#cc-art-clip)">
    <circle cx="48" cy="46" r="40" fill="url(#cc-art-glow)"/>
    <polygon points="${starPoints(48, 48, 35, 18.5)}" fill="rgba(4,12,20,.55)"/>
    <polygon points="${starPoints(48, 48, 32, 17)}" fill="url(#cc-art-star)" stroke="rgba(246,196,83,.72)" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="${starPoints(48, 48, 21.5, 11.5)}" fill="none" stroke="rgba(94,234,212,.35)" stroke-width="0.9" stroke-linejoin="round"/>
    <polygon points="48,32 ${59},38 ${59},48" fill="rgba(246,196,83,.13)"/>
    <polygon points="48,64 ${37},58 ${37},48" fill="rgba(94,234,212,.15)"/>
    <line x1="48" y1="27" x2="48" y2="69" stroke="rgba(236,219,170,.22)" stroke-width="0.8" stroke-dasharray="1.6 2.4"/>
    <line x1="34" y1="40" x2="62" y2="56" stroke="rgba(236,219,170,.16)" stroke-width="0.8" stroke-dasharray="1.6 2.4"/>
    <line x1="62" y1="40" x2="34" y2="56" stroke="rgba(236,219,170,.16)" stroke-width="0.8" stroke-dasharray="1.6 2.4"/>
    ${artPegs.map(([x, y, seat]) => peg(x, y, 3.25, seat, 'cc-art')).join('')}
  </g>
  <rect x="8" y="8" width="80" height="80" rx="17" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cc-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1d4c4c"/>
      <stop offset="1" stop-color="#081922"/>
    </linearGradient>
    <linearGradient id="cc-mini-star" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2f7770"/>
      <stop offset="1" stop-color="#0b2630"/>
    </linearGradient>
    <radialGradient id="cc-mini-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#b6fcf2"/>
      <stop offset="0.45" stop-color="#35c4b1"/>
      <stop offset="1" stop-color="#0a4b50"/>
    </radialGradient>
    <radialGradient id="cc-mini-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff3c2"/>
      <stop offset="0.46" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#8f5710"/>
    </radialGradient>
    <clipPath id="cc-mini-clip"><rect x="5" y="5" width="54" height="54" rx="12"/></clipPath>
  </defs>
  <rect x="5" y="5" width="54" height="54" rx="12" fill="url(#cc-mini-bg)"/>
  <g clip-path="url(#cc-mini-clip)">
    <polygon points="${starPoints(32, 32, 24, 12.8)}" fill="rgba(4,12,20,.5)"/>
    <polygon points="${starPoints(32, 32, 22, 11.8)}" fill="url(#cc-mini-star)" stroke="rgba(246,196,83,.72)" stroke-width="1.3" stroke-linejoin="round"/>
    <polygon points="${starPoints(32, 32, 14.5, 7.8)}" fill="none" stroke="rgba(94,234,212,.35)" stroke-width="0.8" stroke-linejoin="round"/>
    ${miniPegs.map(([x, y, seat]) => peg(x, y, 2.7, seat, 'cc-mini')).join('')}
  </g>
  <rect x="5" y="5" width="54" height="54" rx="12" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
