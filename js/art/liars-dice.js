// Liar's Dice artwork — Lodalite dark/teal/gold palette, leather dice cup and
// spilled pips. Inline SVG only (no external assets).

const PIPS = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [
    [0.28, 0.26],
    [0.72, 0.26],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.74],
    [0.72, 0.74]
  ]
};

function svgDie(x, y, size, face, rotate, prefix, pipFill = '#10242c') {
  const pips = (PIPS[face] || PIPS[1])
    .map(([px, py]) => {
      const cx = (x + px * size).toFixed(2);
      const cy = (y + py * size).toFixed(2);
      const r = (size * (face === 1 ? 0.125 : 0.085)).toFixed(2);
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pipFill}"/>`;
    })
    .join('');
  const rx = (size * 0.2).toFixed(2);
  const cx = (x + size / 2).toFixed(2);
  const cy = (y + size / 2).toFixed(2);
  return `<g transform="rotate(${rotate} ${cx} ${cy})">
    <rect x="${(x + 1).toFixed(2)}" y="${(y + 2).toFixed(2)}" width="${size}" height="${size}" rx="${rx}" fill="rgba(2,8,14,.42)"/>
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="url(#${prefix}-die)" stroke="rgba(255,255,255,.55)" stroke-width="${(size * 0.035).toFixed(2)}"/>
    <rect x="${(x + size * 0.08).toFixed(2)}" y="${(y + size * 0.08).toFixed(2)}" width="${(size * 0.84).toFixed(2)}" height="${(size * 0.84).toFixed(2)}" rx="${(size * 0.14).toFixed(2)}" fill="none" stroke="rgba(120,88,26,.18)" stroke-width="${(size * 0.025).toFixed(2)}"/>
    ${pips}
  </g>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ld-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="ld-art-glow" cx="50%" cy="38%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.34)"/>
      <stop offset="0.6" stop-color="rgba(94,234,212,.07)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="ld-art-cup" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0a2c34"/>
      <stop offset="0.35" stop-color="#1a6670"/>
      <stop offset="0.62" stop-color="#15515c"/>
      <stop offset="1" stop-color="#08222b"/>
    </linearGradient>
    <linearGradient id="ld-art-die" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffdf6"/>
      <stop offset="0.62" stop-color="#f0e4c8"/>
      <stop offset="1" stop-color="#d2bf95"/>
    </linearGradient>
    <linearGradient id="ld-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#ld-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#ld-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>

  <!-- Dice cup (tilted) -->
  <g transform="rotate(-12 48 36)">
    <ellipse cx="50" cy="52" rx="22" ry="5.5" fill="rgba(2,8,14,.45)"/>
    <path d="M31 20 L69 20 L63 50 Q50 56 37 50 Z" fill="url(#ld-art-cup)" stroke="rgba(94,234,212,.4)" stroke-width="1.2"/>
    <ellipse cx="50" cy="20" rx="19" ry="5.5" fill="#0a2730" stroke="url(#ld-art-gold)" stroke-width="2.2"/>
    <ellipse cx="50" cy="20" rx="14" ry="3.4" fill="#04151b"/>
    <path d="M34 39 Q50 45 66 39" fill="none" stroke="url(#ld-art-gold)" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M37 48 Q50 52 63 48" fill="none" stroke="rgba(246,196,83,.55)" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M38 24 L37 37" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="2" stroke-linecap="round"/>
  </g>

  <!-- Spilled dice -->
  ${svgDie(13, 53, 24, 5, -14, 'ld-art')}
  ${svgDie(37, 55, 25, 3, 6, 'ld-art')}
  ${svgDie(63, 48, 22, 6, 18, 'ld-art')}

  <!-- Bluff sparkles -->
  <path d="M78 18 l1.7 4.3 4.3 1.7 -4.3 1.7 -1.7 4.3 -1.7 -4.3 -4.3 -1.7 4.3 -1.7 z" fill="#f6c453" opacity=".9"/>
  <circle cx="18" cy="38" r="1.8" fill="#5eead4" opacity=".85"/>
  <circle cx="80" cy="68" r="1.5" fill="#5eead4" opacity=".7"/>
  <path d="M14 76 q8 4 16 1" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.4" stroke-linecap="round"/>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.8"/>
  <path d="M18 13h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ld-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#155e56"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <linearGradient id="ld-mini-cup" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0a2c34"/>
      <stop offset="0.45" stop-color="#1c6b75"/>
      <stop offset="1" stop-color="#08222b"/>
    </linearGradient>
    <linearGradient id="ld-mini-die" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fffdf6"/>
      <stop offset="1" stop-color="#d2bf95"/>
    </linearGradient>
  </defs>
  <rect x="5" y="5" width="54" height="54" rx="13" fill="url(#ld-mini-bg)"/>
  <rect x="5" y="5" width="54" height="54" rx="13" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
  <g transform="rotate(-10 34 22)">
    <path d="M22 12 L46 12 L42 31 Q34 35 26 31 Z" fill="url(#ld-mini-cup)" stroke="rgba(94,234,212,.4)" stroke-width="1"/>
    <ellipse cx="34" cy="12" rx="12" ry="3.6" fill="#0a2730" stroke="#f6c453" stroke-width="1.8"/>
    <ellipse cx="34" cy="12" rx="8.4" ry="2" fill="#04151b"/>
    <path d="M24 26 Q34 30 44 26" fill="none" stroke="#f6c453" stroke-width="1.8" stroke-linecap="round"/>
  </g>
  ${svgDie(9, 36, 17, 4, -12, 'ld-mini')}
  ${svgDie(28, 38, 18, 2, 5, 'ld-mini')}
  ${svgDie(46, 33, 14, 5, 16, 'ld-mini')}
  <circle cx="14" cy="18" r="1.3" fill="#5eead4" opacity=".85"/>
  <circle cx="52" cy="16" r="1.1" fill="#5eead4" opacity=".7"/>
  <path d="M49 8 l1.1 2.8 2.8 1.1 -2.8 1.1 -1.1 2.8 -1.1 -2.8 -2.8 -1.1 2.8 -1.1 z" fill="#f6c453" opacity=".9"/>
  <path d="M12 53 q10 3 22 0" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;
