// Word Hunt artwork — inline SVG, Lodalite dark/teal/gold palette, no external assets.
// Theme: a 4x4 letter grid with a highlighted word path and gold magnifier.

function letterTile(x, y, size, letter, variant) {
  const fill =
    variant === 'gold'
      ? 'rgba(246,196,83,.24)'
      : variant === 'teal'
        ? 'rgba(94,234,212,.22)'
        : 'rgba(17,62,71,.92)';
  const stroke =
    variant === 'gold'
      ? 'rgba(246,196,83,.85)'
      : variant === 'teal'
        ? 'rgba(94,234,212,.8)'
        : 'rgba(94,234,212,.32)';
  const color = variant === 'gold' ? '#fff2c9' : '#f0fbfa';
  const radius = size * 0.22;
  const fontSize = size * 0.64;
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>
    <text x="${x + size / 2}" y="${y + size / 2 + fontSize * 0.04}" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800" font-size="${fontSize}" fill="${color}">${letter}</text>`;
}

function buildGrid(originX, originY, tile, gap, rows) {
  let out = '';
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      out += letterTile(
        originX + c * (tile + gap),
        originY + r * (tile + gap),
        tile,
        rows[r][c].letter,
        rows[r][c].variant
      );
    }
  }
  return out;
}

const artRows = [
  [
    { letter: 'W', variant: 'teal' },
    { letter: 'O', variant: 'teal' },
    { letter: 'R', variant: 'teal' },
    { letter: 'D', variant: 'teal' }
  ],
  [
    { letter: 'H', variant: 'gold' },
    { letter: 'U', variant: 'gold' },
    { letter: 'N', variant: 'gold' },
    { letter: 'T', variant: 'gold' }
  ],
  [
    { letter: 'E', variant: '' },
    { letter: 'A', variant: '' },
    { letter: 'R', variant: '' },
    { letter: 'S', variant: '' }
  ],
  [
    { letter: 'P', variant: '' },
    { letter: 'L', variant: '' },
    { letter: 'A', variant: '' },
    { letter: 'Y', variant: '' }
  ]
];

const miniRows = [
  [
    { letter: 'W', variant: 'teal' },
    { letter: 'O', variant: 'teal' }
  ],
  [
    { letter: 'R', variant: 'gold' },
    { letter: 'D', variant: 'gold' }
  ]
];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Word Hunt">
  <defs>
    <linearGradient id="wh-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="0.55" stop-color="#0a222a"/>
      <stop offset="1" stop-color="#061319"/>
    </linearGradient>
    <radialGradient id="wh-art-glow" cx="22%" cy="14%" r="80%">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wh-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a3"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
    <clipPath id="wh-art-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>
  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#wh-art-bg)"/>
  <g clip-path="url(#wh-art-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#wh-art-glow)"/>
    <path d="M18 54 L28 44 L38 50 L50 33" fill="none" stroke="rgba(94,234,212,.16)" stroke-width="2" stroke-linecap="round"/>
    ${buildGrid(19, 12, 13, 2.6, artRows)}
    <circle cx="75" cy="72" r="11" fill="rgba(7,24,30,.72)" stroke="url(#wh-art-gold)" stroke-width="3.2"/>
    <circle cx="75" cy="72" r="7" fill="rgba(94,234,212,.14)" stroke="rgba(94,234,212,.55)" stroke-width="1"/>
    <path d="M82.8 79.8 L89.6 86.6" stroke="#f6c453" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M71 68.5 A5.4 5.4 0 0 1 75 64.8" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M82 20 l1.5 3.6 3.6 1.5 -3.6 1.5 -1.5 3.6 -1.5 -3.6 -3.6 -1.5 3.6 -1.5z" fill="#f6c453" opacity="0.85"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.42)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Word Hunt">
  <defs>
    <linearGradient id="wh-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="1" stop-color="#061319"/>
    </linearGradient>
    <linearGradient id="wh-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a3"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#wh-mini-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.2"/>
  ${buildGrid(11, 10, 14, 2.5, miniRows)}
  <circle cx="49.5" cy="47.5" r="8.2" fill="rgba(7,24,30,.75)" stroke="url(#wh-mini-gold)" stroke-width="2.8"/>
  <circle cx="49.5" cy="47.5" r="5" fill="rgba(94,234,212,.15)" stroke="rgba(94,234,212,.55)" stroke-width="0.9"/>
  <path d="M55.4 53.4 L60 58" stroke="#f6c453" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M50 29 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#f6c453" opacity="0.85"/>
</svg>`;

export default { art, mini };
