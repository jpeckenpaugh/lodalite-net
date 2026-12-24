// Onitama artwork — inline SVG in the Lodalite dark/teal/gold palette.
// Theme: a 5x5 temple courtyard board with gold South and teal North masters
// facing each other across the center, students on the wings, glowing temple
// squares, and a movement card showing the Tiger pattern.

function buildBoard(idPrefix, ox, oy, cell, gap) {
  let out = '';
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      const x = ox + c * cell + gap;
      const y = oy + r * cell + gap;
      const size = cell - gap * 2;
      const temple = (r === 0 || r === 4) && c === 2;
      const fill = temple
        ? `url(#${idPrefix}-temple)`
        : (r + c) % 2 === 0
          ? '#12525a'
          : '#0b2a33';
      out += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" rx="${(size * 0.2).toFixed(2)}" fill="${fill}" stroke="rgba(94,234,212,.16)" stroke-width="0.45"/>`;
      if (temple) {
        out += `<circle cx="${(x + size / 2).toFixed(2)}" cy="${(y + size / 2).toFixed(2)}" r="${(size * 0.28).toFixed(2)}" fill="none" stroke="rgba(255,224,138,.7)" stroke-width="0.5" stroke-dasharray="1.1 1"/>`;
      }
    }
  }
  return out;
}

function piece(cx, cy, seat, role, scale = 1) {
  const isMaster = role === 'master';
  const r = (isMaster ? 4.3 : 2.9) * scale;
  const gold = seat === 0;
  const fill = gold
    ? `url(#oa-gold-piece)`
    : `url(#oa-teal-piece)`;
  const stroke = gold ? '#fff2c8' : '#7ff3e2';
  const glyph = isMaster
    ? `<path d="M${(cx - r * 0.52).toFixed(2)} ${(cy + r * 0.2).toFixed(2)} L${(cx - r * 0.34).toFixed(2)} ${(cy - r * 0.36).toFixed(2)} L${(cx - r * 0.1).toFixed(2)} ${(cy - r * 0.04).toFixed(2)} L${cx.toFixed(2)} ${(cy - r * 0.5).toFixed(2)} L${(cx + r * 0.1).toFixed(2)} ${(cy - r * 0.04).toFixed(2)} L${(cx + r * 0.34).toFixed(2)} ${(cy - r * 0.36).toFixed(2)} L${(cx + r * 0.52).toFixed(2)} ${(cy + r * 0.2).toFixed(2)} Z" fill="${gold ? '#4a2d06' : '#d8fff9'}" opacity="0.9"/>`
    : `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r * 0.32).toFixed(2)}" fill="${gold ? '#4a2d06' : '#d8fff9'}" opacity="0.85"/>`;
  return `<g>
    <ellipse cx="${(cx + 0.4 * scale).toFixed(2)}" cy="${(cy + r * 0.92).toFixed(2)}" rx="${(r * 0.92).toFixed(2)}" ry="${(r * 0.34).toFixed(2)}" fill="rgba(2,10,14,.45)"/>
    <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="${fill}" stroke="${stroke}" stroke-width="${(isMaster ? 0.7 : 0.5).toFixed(2)}"/>
    ${glyph}
  </g>`;
}

function cardMotif(idPrefix, x, y, w, h) {
  const cell = w / 7;
  const gx = x + cell;
  const gy = y + cell;
  const size = cell * 5;
  const step = size / 5;
  const dots = [
    [2, 0],
    [2, 1],
    [2, 3],
    [2, 4]
  ];
  let grid = `<rect x="${gx.toFixed(2)}" y="${gy.toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" rx="${(cell * 0.6).toFixed(2)}" fill="#061a21" stroke="rgba(246,196,83,.55)" stroke-width="0.5"/>`;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      const cx = gx + (c + 0.5) * step;
      const cy = gy + (r + 0.5) * step;
      if (r === 2 && c === 2) {
        grid += `<rect x="${(cx - step * 0.28).toFixed(2)}" y="${(cy - step * 0.28).toFixed(2)}" width="${(step * 0.56).toFixed(2)}" height="${(step * 0.56).toFixed(2)}" rx="${(step * 0.12).toFixed(2)}" fill="#123b44" stroke="#ffe08a" stroke-width="0.45"/>`;
      } else if (dots.some(([dr, dc]) => dr === r && dc === c)) {
        grid += `<rect x="${(cx - step * 0.22).toFixed(2)}" y="${(cy - step * 0.22).toFixed(2)}" width="${(step * 0.44).toFixed(2)}" height="${(step * 0.44).toFixed(2)}" rx="${(step * 0.1).toFixed(2)}" fill="#f6c453"/>`;
      }
    }
  }
  return `<g transform="rotate(7 ${(x + w / 2).toFixed(2)} ${(y + h / 2).toFixed(2)})">
    <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${(w * 0.13).toFixed(2)}" fill="url(#${idPrefix}-card)" stroke="rgba(246,196,83,.7)" stroke-width="0.7"/>
    ${grid}
    <rect x="${(x + w * 0.25).toFixed(2)}" y="${(y + h - cell * 1.25).toFixed(2)}" width="${(w * 0.5).toFixed(2)}" height="${(cell * 0.42).toFixed(2)}" rx="${(cell * 0.2).toFixed(2)}" fill="rgba(246,196,83,.55)"/>
  </g>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="oa-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.55" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="oa-felt" cx="50%" cy="56%" r="64%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.52"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="oa-gold-piece" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fff8e4"/>
      <stop offset="0.55" stop-color="#f2d28d"/>
      <stop offset="1" stop-color="#b8892a"/>
    </linearGradient>
    <linearGradient id="oa-teal-piece" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#3a7b86"/>
      <stop offset="0.55" stop-color="#17404d"/>
      <stop offset="1" stop-color="#07141c"/>
    </linearGradient>
    <linearGradient id="oa-temple" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6b5722"/>
      <stop offset="1" stop-color="#3a3115"/>
    </linearGradient>
    <linearGradient id="oa-card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#174a54"/>
      <stop offset="1" stop-color="#0a2029"/>
    </linearGradient>
    <linearGradient id="oa-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <filter id="oa-glow" x="-35%" y="-35%" width="170%" height="170%">
      <feGaussianBlur stdDeviation="1.3" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="oa-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>

  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#oa-bg)"/>
  <g clip-path="url(#oa-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#oa-felt)"/>

    <!-- 5x5 courtyard board -->
    <rect x="12" y="15" width="66" height="66" rx="11" fill="#08222a" stroke="rgba(246,196,83,.58)" stroke-width="1.2"/>
    ${buildBoard('oa', 14.5, 17.5, 12.4, 0.9)}

    <!-- Center movement arcs suggesting the card-driven jumps -->
    <path d="M48 30 Q61 48 48 66" fill="none" stroke="rgba(246,196,83,.28)" stroke-width="0.7" stroke-dasharray="2 2"/>
    <path d="M44 30 Q31 48 44 66" fill="none" stroke="rgba(94,234,212,.28)" stroke-width="0.7" stroke-dasharray="2 2"/>

    <!-- North pieces (teal, top) -->
    ${piece(21.7, 23.9, 1, 'student', 0.86)}
    ${piece(74.3, 23.9, 1, 'student', 0.86)}
    <g filter="url(#oa-glow)">
      ${piece(48, 23.9, 1, 'master', 1)}
    </g>

    <!-- South pieces (gold, bottom) -->
    ${piece(21.7, 72.1, 0, 'student', 0.86)}
    ${piece(74.3, 72.1, 0, 'student', 0.86)}
    <g filter="url(#oa-glow)">
      ${piece(48, 72.1, 0, 'master', 1)}
    </g>

    <!-- Movement card overlay -->
    ${cardMotif('oa', 58, 36, 27, 33)}

    <!-- Gold gem and sparkles -->
    <g transform="rotate(45 82 14)">
      <rect x="76.5" y="8.5" width="11" height="11" rx="2.6" fill="url(#oa-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.8"/>
      <rect x="79" y="11" width="4.2" height="4.2" rx="1.2" fill="rgba(255,255,255,.35)"/>
    </g>
    <path d="M11 22 l1.1 2.6 2.6 1.1 -2.6 1.1 -1.1 2.6 -1.1 -2.6 -2.6 -1.1 2.6 -1.1z" fill="#f6c453" opacity="0.92"/>
    <path d="M82 78 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4" opacity="0.88"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="om-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="om-gold-piece" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fff8e4"/>
      <stop offset="0.55" stop-color="#f2d28d"/>
      <stop offset="1" stop-color="#b8892a"/>
    </linearGradient>
    <linearGradient id="om-teal-piece" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#3a7b86"/>
      <stop offset="0.55" stop-color="#17404d"/>
      <stop offset="1" stop-color="#07141c"/>
    </linearGradient>
    <linearGradient id="om-temple" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6b5722"/>
      <stop offset="1" stop-color="#3a3115"/>
    </linearGradient>
    <linearGradient id="om-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <filter id="om-glow" x="-35%" y="-35%" width="170%" height="170%">
      <feGaussianBlur stdDeviation="0.9" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#om-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.1"/>

  <rect x="9" y="10" width="46" height="46" rx="8" fill="#08222a" stroke="rgba(246,196,83,.55)" stroke-width="1"/>
  ${buildBoard('om', 11, 12, 8.4, 0.7)}

  <!-- Facing masters and wings -->
  ${piece(17.4, 17.4, 1, 'student', 0.52)}
  ${piece(46.6, 17.4, 1, 'student', 0.52)}
  <g filter="url(#om-glow)">
    ${piece(32, 17.4, 1, 'master', 0.62)}
    ${piece(32, 48.6, 0, 'master', 0.62)}
  </g>
  ${piece(17.4, 48.6, 0, 'student', 0.52)}
  ${piece(46.6, 48.6, 0, 'student', 0.52)}

  <!-- Mini Tiger card corner -->
  <g transform="rotate(8 52 11)">
    <rect x="46" y="5.5" width="12" height="14" rx="2.4" fill="#0d313a" stroke="rgba(246,196,83,.7)" stroke-width="0.7"/>
    <rect x="50.6" y="8.2" width="2.8" height="2.8" rx="0.5" fill="#f6c453"/>
    <rect x="50.6" y="12.2" width="2.8" height="2.8" rx="0.5" fill="#f6c453"/>
  </g>

  <g filter="url(#om-glow)">
    <path d="M48.5 9 L50 12.5 L53.5 14 L50 15.5 L48.5 19 L47 15.5 L43.5 14 L47 12.5 Z" fill="url(#om-gold)" opacity="0.92"/>
  </g>
</svg>`;

export default { art, mini };
