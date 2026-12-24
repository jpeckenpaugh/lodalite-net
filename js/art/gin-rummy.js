// Gin Rummy artwork — inline SVG, Lodalite dark/teal/gold palette.
// Theme: a fanned hand of cards (A♠, K♥, Q♦) over a teal felt table with a
// gold gem and a subtle "GIN" sparkle.

function playingCard(x, y, w, h, rotate, rank, suit, red, idPrefix) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const color = red ? '#c22a36' : '#16202c';
  const rankSize = h * 0.24;
  const suitSize = h * 0.4;
  return `<g transform="rotate(${rotate} ${cx} ${cy})">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.11}" fill="url(#${idPrefix}-paper)" stroke="rgba(255,255,255,.75)" stroke-width="0.7"/>
    <rect x="${x + 1.6}" y="${y + 1.6}" width="${w - 3.2}" height="${h - 3.2}" rx="${w * 0.08}" fill="none" stroke="rgba(20,32,44,.14)" stroke-width="0.6"/>
    <text x="${x + w * 0.2}" y="${y + h * 0.24}" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="900" font-size="${rankSize}" fill="${color}">${rank}</text>
    <text x="${x + w * 0.2}" y="${y + h * 0.4}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${rankSize * 0.85}" fill="${color}">${suit}</text>
    <text x="${cx + w * 0.08}" y="${cy + h * 0.14}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${suitSize}" fill="${color}" opacity="0.92">${suit}</text>
  </g>`;
}

function gemPath(cx, cy, r, idPrefix) {
  return `<g transform="rotate(45 ${cx} ${cy})">
    <rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" rx="${r * 0.28}" fill="url(#${idPrefix}-gold)" stroke="rgba(255,244,204,.8)" stroke-width="0.9"/>
    <rect x="${cx - r * 0.55}" y="${cy - r * 0.55}" width="${r * 1.1}" height="${r * 1.1}" rx="${r * 0.16}" fill="rgba(255,255,255,.22)"/>
  </g>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Gin Rummy">
  <defs>
    <linearGradient id="gr-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.5" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="gr-art-felt" cx="50%" cy="62%" r="62%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gr-art-paper" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e2dccb"/>
    </linearGradient>
    <linearGradient id="gr-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <clipPath id="gr-art-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>
  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#gr-art-bg)"/>
  <g clip-path="url(#gr-art-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#gr-art-felt)"/>
    <ellipse cx="48" cy="82" rx="34" ry="8" fill="rgba(2,10,14,.42)"/>
    ${playingCard(15, 27, 27, 39, -17, 'Q', '♦', true, 'gr-art')}
    ${playingCard(53, 24, 27, 39, 16, 'K', '♥', true, 'gr-art')}
    ${playingCard(33, 18, 29, 42, -1, 'A', '♠', false, 'gr-art')}
    ${gemPath(74, 24, 8.5, 'gr-art')}
    <path d="M13 22 l1.4 3.3 3.3 1.4 -3.3 1.4 -1.4 3.3 -1.4 -3.3 -3.3 -1.4 3.3 -1.4z" fill="#f6c453" opacity="0.9"/>
    <path d="M20 68 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1z" fill="#5eead4" opacity="0.85"/>
    <path d="M36 13 C48 6, 62 7, 70 14" fill="none" stroke="rgba(246,196,83,.34)" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M27 78 h42" stroke="rgba(94,234,212,.25)" stroke-width="1.2" stroke-linecap="round"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Gin Rummy">
  <defs>
    <linearGradient id="gr-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="gr-mini-paper" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e2dccb"/>
    </linearGradient>
    <linearGradient id="gr-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#gr-mini-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.2"/>
  <ellipse cx="32" cy="52" rx="20" ry="4.5" fill="rgba(2,10,14,.4)"/>
  ${playingCard(12, 16, 19, 28, -14, 'K', '♥', true, 'gr-mini')}
  ${playingCard(33, 15, 19, 28, 13, 'A', '♠', false, 'gr-mini')}
  ${gemPath(51, 17, 5.4, 'gr-mini')}
  <path d="M9 46 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#f6c453" opacity="0.9"/>
</svg>`;

export default { art, mini };
