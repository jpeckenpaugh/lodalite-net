// Quarto artwork — inline SVG, Lodalite dark/teal/gold gem palette.
// Theme: a 4x4 Quarto board with attribute-rich pieces (light/dark, round/
// square, hollow/solid, short/tall) and a glowing gold diagonal of four solid
// pieces; a gold gem sparkles in the corner.

function pieceShape(cx, cy, attrs, idPrefix, scale = 1) {
  const { color, shape, fill, height } = attrs;
  const r = (height === 'tall' ? 5.1 : 3.2) * scale;
  const light = color === 'light';
  const solid = fill === 'solid';

  let fillAttr;
  let stroke;
  let strokeWidth;
  if (solid && light) {
    fillAttr = `url(#${idPrefix}-ivory)`;
    stroke = '#fff8e4';
    strokeWidth = 0.7;
  } else if (solid && !light) {
    fillAttr = `url(#${idPrefix}-obsidian)`;
    stroke = '#5eead4';
    strokeWidth = 0.7;
  } else if (!solid && light) {
    fillAttr = 'rgba(5,18,24,.55)';
    stroke = '#f4e3b8';
    strokeWidth = 2.1;
  } else {
    fillAttr = 'rgba(5,18,24,.55)';
    stroke = '#5eead4';
    strokeWidth = 2.1;
  }

  let body;
  if (shape === 'round') {
    body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fillAttr}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
  } else {
    const half = r * 0.9;
    body = `<rect x="${cx - half}" y="${cy - half}" width="${half * 2}" height="${half * 2}" rx="${half * 0.36}" fill="${fillAttr}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
  }

  let gloss = '';
  if (solid) {
    const gr = r * 0.34;
    const glossFill = light ? 'rgba(255,255,255,.65)' : 'rgba(94,234,212,.4)';
    if (shape === 'round') {
      gloss = `<circle cx="${cx - r * 0.3}" cy="${cy - r * 0.32}" r="${gr}" fill="${glossFill}"/>`;
    } else {
      const half = r * 0.24;
      gloss = `<rect x="${cx - r * 0.5}" y="${cy - r * 0.52}" width="${half * 2}" height="${half * 2}" rx="${half * 0.5}" fill="${glossFill}"/>`;
    }
  }

  return `<g>
    <ellipse cx="${cx + 0.5 * scale}" cy="${cy + 3.7 * scale}" rx="${r * 0.92}" ry="${r * 0.38}" fill="rgba(2,10,14,.42)"/>
    ${body}${gloss}
  </g>`;
}

function boardCells(ox, oy, cell, gap, idPrefix, winning = 'diag') {
  let out = '';
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const x = ox + c * cell + gap;
      const y = oy + r * cell + gap;
      const size = cell - gap * 2;
      const onWin = winning === 'diag' && r === c;
      const onWinRow = winning === 'row' && r === 1;
      const isWin = onWin || onWinRow;
      out += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.18}" fill="${
        isWin ? `url(#${idPrefix}-win)` : (r + c) % 2 === 0 ? '#12525a' : '#0c3a43'
      }" stroke="rgba(94,234,212,.16)" stroke-width="0.5"/>`;
    }
  }
  return out;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="qa-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.55" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="qa-felt" cx="50%" cy="58%" r="62%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="qa-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="qa-ivory" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fffdf2"/>
      <stop offset="0.6" stop-color="#f4e0b4"/>
      <stop offset="1" stop-color="#d9bb82"/>
    </linearGradient>
    <linearGradient id="qa-obsidian" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2c4357"/>
      <stop offset="0.6" stop-color="#122130"/>
      <stop offset="1" stop-color="#070d14"/>
    </linearGradient>
    <linearGradient id="qa-win" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7a6426"/>
      <stop offset="0.5" stop-color="#a5802c"/>
      <stop offset="1" stop-color="#6d541c"/>
    </linearGradient>
    <filter id="qa-glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="1.4" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="qa-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>

  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#qa-bg)"/>
  <g clip-path="url(#qa-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#qa-felt)"/>

    <rect x="13.5" y="13.5" width="69" height="69" rx="12" fill="#08222a" stroke="rgba(246,196,83,.58)" stroke-width="1.3"/>
    ${boardCells(16, 16, 16, 1.2, 'qa')}

    <path d="M24 24 L72 72" stroke="#f6c453" stroke-width="2.6" stroke-linecap="round" opacity="0.4" filter="url(#qa-glow)"/>
    <rect x="13.5" y="13.5" width="69" height="69" rx="12" fill="none" stroke="rgba(94,234,212,.2)" stroke-width="0.6"/>

    <!-- Off-diagonal pieces: hollow squares / rounds in short and tall forms -->
    ${pieceShape(40, 24, { color: 'dark', shape: 'round', fill: 'hollow', height: 'short' }, 'qa')}
    ${pieceShape(72, 24, { color: 'light', shape: 'square', fill: 'hollow', height: 'tall' }, 'qa')}
    ${pieceShape(24, 40, { color: 'light', shape: 'square', fill: 'hollow', height: 'short' }, 'qa')}
    ${pieceShape(56, 40, { color: 'dark', shape: 'round', fill: 'hollow', height: 'tall' }, 'qa')}
    ${pieceShape(24, 56, { color: 'dark', shape: 'square', fill: 'hollow', height: 'tall' }, 'qa')}
    ${pieceShape(72, 56, { color: 'light', shape: 'round', fill: 'hollow', height: 'short' }, 'qa')}
    ${pieceShape(40, 72, { color: 'dark', shape: 'square', fill: 'hollow', height: 'short' }, 'qa')}
    ${pieceShape(56, 72, { color: 'light', shape: 'round', fill: 'hollow', height: 'tall' }, 'qa')}

    <!-- Winning diagonal: four SOLID pieces sharing the solid-fill attribute -->
    <g filter="url(#qa-glow)">
      ${pieceShape(24, 24, { color: 'light', shape: 'round', fill: 'solid', height: 'tall' }, 'qa')}
      ${pieceShape(40, 40, { color: 'dark', shape: 'square', fill: 'solid', height: 'tall' }, 'qa')}
      ${pieceShape(56, 56, { color: 'light', shape: 'square', fill: 'solid', height: 'short' }, 'qa')}
      ${pieceShape(72, 72, { color: 'dark', shape: 'round', fill: 'solid', height: 'short' }, 'qa')}
    </g>

    <!-- Empty-cell hints -->
    <circle cx="56" cy="24" r="1.2" fill="rgba(94,234,212,.32)"/>
    <circle cx="24" cy="72" r="1.2" fill="rgba(94,234,212,.32)"/>

    <!-- Gold gem and sparkles -->
    <g transform="rotate(45 82 14)">
      <rect x="76.5" y="8.5" width="11" height="11" rx="2.6" fill="url(#qa-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.8"/>
      <rect x="79" y="11" width="4.2" height="4.2" rx="1.2" fill="rgba(255,255,255,.35)"/>
    </g>
    <path d="M13 18 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#f6c453" opacity="0.92"/>
    <path d="M82 75 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4" opacity="0.88"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="qm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="qm-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="qm-ivory" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fffdf2"/>
      <stop offset="0.6" stop-color="#f4e0b4"/>
      <stop offset="1" stop-color="#d9bb82"/>
    </linearGradient>
    <linearGradient id="qm-obsidian" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2c4357"/>
      <stop offset="0.6" stop-color="#122130"/>
      <stop offset="1" stop-color="#070d14"/>
    </linearGradient>
    <linearGradient id="qm-win" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7a6426"/>
      <stop offset="1" stop-color="#6d541c"/>
    </linearGradient>
    <filter id="qm-glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="0.9" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#qm-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.1"/>

  <rect x="10" y="11" width="44" height="44" rx="8" fill="#08222a" stroke="rgba(246,196,83,.55)" stroke-width="1"/>
  ${boardCells(11.5, 12.5, 10.5, 0.9, 'qm')}
  <path d="M16.75 17.75 L48.25 49.25" stroke="#f6c453" stroke-width="2" stroke-linecap="round" opacity="0.45" filter="url(#qm-glow)"/>

  ${pieceShape(27.25, 28.25, { color: 'dark', shape: 'round', fill: 'hollow', height: 'short' }, 'qm', 0.58)}
  ${pieceShape(48.25, 28.25, { color: 'light', shape: 'square', fill: 'hollow', height: 'tall' }, 'qm', 0.58)}
  ${pieceShape(27.25, 49.25, { color: 'dark', shape: 'square', fill: 'hollow', height: 'tall' }, 'qm', 0.58)}
  ${pieceShape(48.25, 17.75, { color: 'light', shape: 'round', fill: 'hollow', height: 'short' }, 'qm', 0.58)}

  <g filter="url(#qm-glow)">
    ${pieceShape(16.75, 17.75, { color: 'light', shape: 'round', fill: 'solid', height: 'tall' }, 'qm', 0.58)}
    ${pieceShape(27.25, 28.25, { color: 'dark', shape: 'square', fill: 'solid', height: 'tall' }, 'qm', 0.58)}
    ${pieceShape(37.75, 38.75, { color: 'light', shape: 'square', fill: 'solid', height: 'short' }, 'qm', 0.58)}
    ${pieceShape(48.25, 49.25, { color: 'dark', shape: 'round', fill: 'solid', height: 'short' }, 'qm', 0.58)}
  </g>

  <g transform="rotate(45 53 11)">
    <rect x="49.4" y="7.4" width="7.2" height="7.2" rx="1.7" fill="url(#qm-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.6"/>
  </g>
</svg>`;

export default { art, mini };
