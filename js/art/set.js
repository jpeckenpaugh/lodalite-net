// Set artwork — inline SVG, Lodalite dark/teal/gold gem palette.
// Theme: three fanned Set cards showing the three shapes, three colors and
// three shades, with a glowing gold gem in the corner.

function diamond(cx, cy, rx, ry, fill, stroke, strokeWidth) {
  const points = [
    `${cx},${cy - ry}`,
    `${cx + rx},${cy}`,
    `${cx},${cy + ry}`,
    `${cx - rx},${cy}`
  ].join(' ');
  return `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
}

function oval(cx, cy, rx, ry, fill, stroke, strokeWidth) {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
}

function squiggle(cx, cy, w, h, fill, stroke, strokeWidth) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const yTop = cy - h / 2;
  const yBottom = cy + h / 2;
  const d = [
    `M${x0} ${cy + h * 0.16}`,
    `C${x0 + w * 0.14} ${yTop - h * 0.12}, ${cx - w * 0.12} ${yTop - h * 0.08}, ${cx} ${cy}`,
    `C${cx + w * 0.12} ${yBottom + h * 0.08}, ${x1 - w * 0.14} ${yBottom + h * 0.12}, ${x1} ${cy - h * 0.16}`,
    `C${x1 - w * 0.16} ${yTop}, ${cx + w * 0.2} ${yTop}, ${cx} ${cy}`,
    `C${cx - w * 0.2} ${yBottom}, ${x0 + w * 0.16} ${yBottom}, ${x0} ${cy + h * 0.16}`,
    'Z'
  ].join(' ');
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
}

function cardFace(x, y, w, h, rx) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#sa-card)" stroke="rgba(246,196,83,.78)" stroke-width="1.05"/>
  <rect x="${x + 1.6}" y="${y + 1.6}" width="${w - 3.2}" height="${h - 3.2}" rx="${rx - 1}" fill="none" stroke="rgba(94,234,212,.2)" stroke-width="0.5"/>`;
}

function miniCardFace(x, y, w, h, rx, prefix) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${prefix}-card)" stroke="rgba(246,196,83,.78)" stroke-width="0.9"/>
  <rect x="${x + 1.1}" y="${y + 1.1}" width="${w - 2.2}" height="${h - 2.2}" rx="${Math.max(1, rx - 0.8)}" fill="none" stroke="rgba(94,234,212,.2)" stroke-width="0.4"/>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sa-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.55" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="sa-felt" cx="50%" cy="58%" r="62%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sa-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="sa-card" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#175766"/>
      <stop offset="0.55" stop-color="#0d3a46"/>
      <stop offset="1" stop-color="#082630"/>
    </linearGradient>
    <pattern id="sa-stripes-green" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
      <rect width="4" height="4" fill="rgba(9,34,42,0.15)"/>
      <rect width="1.8" height="4" fill="#5ee98b"/>
    </pattern>
    <filter id="sa-glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="1.5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="sa-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#020b0f" flood-opacity="0.65"/>
    </filter>
    <clipPath id="sa-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>

  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#sa-bg)"/>
  <g clip-path="url(#sa-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#sa-felt)"/>

    <!-- Fanned cards -->
    <g filter="url(#sa-shadow)">
      <g transform="rotate(-13 28 49)">
        ${cardFace(11, 25, 29, 47, 4.5)}
        ${diamond(25.5, 39, 6.2, 5.2, 'none', '#ff7a7a', 1.8)}
        ${diamond(25.5, 55, 6.2, 5.2, 'none', '#ff7a7a', 1.8)}
      </g>

      <g transform="rotate(-1 48 49)">
        ${cardFace(33, 22, 29, 47, 4.5)}
        ${oval(47.5, 34, 6.2, 4.2, 'url(#sa-stripes-green)', '#5ee98b', 1.1)}
        ${oval(47.5, 45.5, 6.2, 4.2, 'url(#sa-stripes-green)', '#5ee98b', 1.1)}
        ${oval(47.5, 57, 6.2, 4.2, 'url(#sa-stripes-green)', '#5ee98b', 1.1)}
      </g>

      <g transform="rotate(13 67 50)">
        ${cardFace(55, 25, 29, 47, 4.5)}
        <g filter="url(#sa-glow)">
          ${squiggle(69.5, 47, 16, 20, '#c9a2ff', '#e4d0ff', 0.9)}
        </g>
      </g>
    </g>

    <!-- Gold gem and sparkles -->
    <g transform="rotate(45 81 15)" filter="url(#sa-glow)">
      <rect x="75.5" y="9.5" width="11" height="11" rx="2.6" fill="url(#sa-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.8"/>
      <rect x="78" y="12" width="4.2" height="4.2" rx="1.2" fill="rgba(255,255,255,.35)"/>
    </g>
    <path d="M13.5 16 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#f6c453" opacity="0.92"/>
    <path d="M83 78 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4" opacity="0.88"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="sm-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="sm-card" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#175766"/>
      <stop offset="0.6" stop-color="#0d3a46"/>
      <stop offset="1" stop-color="#082630"/>
    </linearGradient>
    <pattern id="sm-stripes-green" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
      <rect width="3" height="3" fill="rgba(9,34,42,0.15)"/>
      <rect width="1.3" height="3" fill="#5ee98b"/>
    </pattern>
    <filter id="sm-glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="0.9" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#sm-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.1"/>

  <g transform="rotate(-9 24 34)">
    ${miniCardFace(9, 17, 23, 32, 4, 'sm')}
    ${diamond(20.5, 28, 5, 4.2, 'none', '#ff7a7a', 1.4)}
    ${diamond(20.5, 40, 5, 4.2, 'none', '#ff7a7a', 1.4)}
  </g>

  <g transform="rotate(8 41 32)">
    ${miniCardFace(27, 13, 25, 36, 4.2, 'sm')}
    ${oval(39.5, 22, 5, 3.4, 'url(#sm-stripes-green)', '#5ee98b', 0.9)}
    ${oval(39.5, 31, 5, 3.4, 'url(#sm-stripes-green)', '#5ee98b', 0.9)}
    <g filter="url(#sm-glow)">
      ${squiggle(39.5, 40, 13, 11, '#c9a2ff', '#e4d0ff', 0.7)}
    </g>
  </g>

  <g transform="rotate(45 54 12)" filter="url(#sm-glow)">
    <rect x="49.8" y="7.8" width="8.4" height="8.4" rx="2" fill="url(#sm-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.6"/>
  </g>
</svg>`;

export default { art, mini };
