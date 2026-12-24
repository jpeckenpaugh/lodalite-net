// Spelling Bee artwork — inline SVG, Lodalite dark/teal/gold palette, no
// external assets.  Full art: a seven-cell honeycomb flower with a gold center
// letter, teal outer cells, sparkles and honey-gold accents.  Mini: a single
// large gold hexagon with a few teal satellite cells.

const fmt = (value) => Number(value).toFixed(2);

/**
 * Flat-top hexagon points for a cell centered at (cx, cy) with width w.
 * Height is w * sqrt(3) / 2, matching the CSS honeycomb geometry.
 */
function hexPoints(cx, cy, w) {
  const halfW = w / 2;
  const halfH = (w * Math.sqrt(3)) / 4;
  const points = [
    [cx - halfW, cy],
    [cx - halfW / 2, cy - halfH],
    [cx + halfW / 2, cy - halfH],
    [cx + halfW, cy],
    [cx + halfW / 2, cy + halfH],
    [cx - halfW / 2, cy + halfH]
  ];
  return points.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' ');
}

function flowerCells(cx, cy, w) {
  const dx = w * 0.75;
  const dy = (w * Math.sqrt(3)) / 4;
  return {
    center: [cx, cy],
    outer: [
      [cx, cy - 2 * dy],
      [cx + dx, cy - dy],
      [cx + dx, cy + dy],
      [cx, cy + 2 * dy],
      [cx - dx, cy + dy],
      [cx - dx, cy - dy]
    ]
  };
}

function outerGlyphs(cells, letters, w, fontSize) {
  let out = '';
  for (let i = 0; i < letters.length; i += 1) {
    const [x, y] = cells[i];
    out += `<text x="${fmt(x)}" y="${fmt(y + fontSize * 0.35)}" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-weight="800" font-size="${fontSize}" fill="#eafffb">${letters[i]}</text>`;
  }
  return out;
}

function outerHexes(cells, w) {
  return cells
    .map(
      ([x, y]) =>
        `<polygon points="${hexPoints(x, y, w)}" fill="url(#sb-art-hex)" stroke="#5eead4" stroke-opacity="0.62" stroke-width="0.9"/>`
    )
    .join('\n    ');
}

const artCells = flowerCells(48, 48, 22.6);
const artOuterLabels = ['H', 'O', 'N', 'Y', 'S', 'E'];

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sb-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="sb-art-glow" cx="50%" cy="46%" r="58%">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.26"/>
      <stop offset="0.6" stop-color="#5eead4" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#f6c453" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sb-art-hex" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#1a6068"/>
      <stop offset="0.55" stop-color="#0d3942"/>
      <stop offset="1" stop-color="#08252d"/>
    </linearGradient>
    <linearGradient id="sb-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff0be"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="sb-art-gold-line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#f6c453" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#ffe7a3" stop-opacity="0.85"/>
      <stop offset="1" stop-color="#f6c453" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <rect x="1.5" y="1.5" width="93" height="93" rx="20" fill="url(#sb-art-bg)"/>
  <rect x="1.5" y="1.5" width="93" height="93" rx="20" fill="url(#sb-art-glow)"/>
  <rect x="1.5" y="1.5" width="93" height="93" rx="20" fill="none" stroke="#5eead4" stroke-opacity="0.28" stroke-width="1.2"/>

  <!-- Honeycomb flower -->
  <g>
    ${outerHexes(artCells.outer, 22.6)}
    <polygon points="${hexPoints(artCells.center[0], artCells.center[1], 22.6)}" fill="url(#sb-art-gold)" stroke="#fff3cf" stroke-opacity="0.88" stroke-width="1.2"/>
    <polygon points="${hexPoints(artCells.center[0], artCells.center[1], 16.4)}" fill="none" stroke="#7a5a1a" stroke-opacity="0.38" stroke-width="0.9"/>
  </g>

  <!-- Letters -->
  ${outerGlyphs(artCells.outer, artOuterLabels, 22.6, 9.4)}
  <text x="${fmt(artCells.center[0])}" y="${fmt(artCells.center[1] + 4.6)}" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-weight="900" font-size="13.4" fill="#2a1c05">B</text>

  <!-- Sparkles and honey accents -->
  <path d="M79 13 l1.2 3.1 3.1 1.2 -3.1 1.2 -1.2 3.1 -1.2 -3.1 -3.1 -1.2 3.1 -1.2 z" fill="#f6c453" opacity="0.95"/>
  <path d="M15 20 l0.9 2.3 2.3 0.9 -2.3 0.9 -0.9 2.3 -0.9 -2.3 -2.3 -0.9 2.3 -0.9 z" fill="#5eead4" opacity="0.85"/>
  <circle cx="82" cy="72" r="1.6" fill="#5eead4" opacity="0.75"/>
  <circle cx="13" cy="68" r="1.3" fill="#f6c453" opacity="0.8"/>
  <path d="M24 86 q24 4 48 0" fill="none" stroke="url(#sb-art-gold-line)" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

const miniCells = flowerCells(32, 31, 29.5);
const miniCenter = miniCells.center;
const miniTop = [32, 10.5];
const miniLeft = [11.5, 42.5];
const miniRight = [52.5, 42.5];

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sb-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12554e"/>
      <stop offset="0.6" stop-color="#0b2c36"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <linearGradient id="sb-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff0be"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="sb-mini-teal" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#1c6a72"/>
      <stop offset="1" stop-color="#0a2d36"/>
    </linearGradient>
    <radialGradient id="sb-mini-glow" cx="50%" cy="48%" r="55%">
      <stop offset="0" stop-color="#f6c453" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#f6c453" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect x="1.5" y="1.5" width="61" height="61" rx="15" fill="url(#sb-mini-bg)"/>
  <rect x="1.5" y="1.5" width="61" height="61" rx="15" fill="url(#sb-mini-glow)"/>
  <rect x="1.5" y="1.5" width="61" height="61" rx="15" fill="none" stroke="#5eead4" stroke-opacity="0.3" stroke-width="1.1"/>

  <!-- Small satellite cells -->
  <polygon points="${hexPoints(miniTop[0], miniTop[1], 15.5)}" fill="url(#sb-mini-teal)" stroke="#5eead4" stroke-opacity="0.55" stroke-width="1"/>
  <polygon points="${hexPoints(miniLeft[0], miniLeft[1], 15.5)}" fill="url(#sb-mini-teal)" stroke="#5eead4" stroke-opacity="0.55" stroke-width="1"/>
  <polygon points="${hexPoints(miniRight[0], miniRight[1], 15.5)}" fill="url(#sb-mini-teal)" stroke="#5eead4" stroke-opacity="0.55" stroke-width="1"/>

  <!-- Big golden center cell -->
  <polygon points="${hexPoints(miniCenter[0], miniCenter[1], 30)}" fill="url(#sb-mini-gold)" stroke="#fff3cf" stroke-opacity="0.9" stroke-width="1.4"/>
  <polygon points="${hexPoints(miniCenter[0], miniCenter[1], 22.5)}" fill="none" stroke="#7a5a1a" stroke-opacity="0.36" stroke-width="1.1"/>
  <text x="${fmt(miniCenter[0])}" y="${fmt(miniCenter[1] + 6.4)}" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-weight="900" font-size="19" fill="#2a1c05">B</text>

  <!-- Little bee dots -->
  <circle cx="13" cy="14" r="1.4" fill="#f6c453" opacity="0.9"/>
  <circle cx="52" cy="52" r="1.5" fill="#5eead4" opacity="0.8"/>
  <path d="M47 9 l0.9 2.3 2.3 0.9 -2.3 0.9 -0.9 2.3 -0.9 -2.3 -2.3 -0.9 2.3 -0.9 z" fill="#f6c453" opacity="0.92"/>
</svg>`;
