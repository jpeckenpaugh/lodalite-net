// Peg Solitaire artwork — English 33-hole cross board with glowing teal and
// gold pegs and one empty centre hole, on the Lodalite dark/teal/gold palette.
// Inline SVG only, no external assets. Gradient ids are prefixed pg-art- /
// pg-mini-.

const BOARD_HOLES = [];
for (let r = 0; r < 7; r += 1) {
  for (let c = 0; c < 7; c += 1) {
    if ((r >= 2 && r <= 4) || (c >= 2 && c <= 4)) {
      BOARD_HOLES.push({ r, c, center: r === 3 && c === 3 });
    }
  }
}

function fmt(value) {
  return String(Number(value.toFixed(2)));
}

function crossPath(cx, cy, cell) {
  const x = (c) => fmt(cx + (c - 3.5) * cell);
  const y = (r) => fmt(cy + (r - 3.5) * cell);
  return [
    `M${x(2)} ${y(0)}`,
    `H${x(5)}`,
    `V${y(2)}`,
    `H${x(7)}`,
    `V${y(5)}`,
    `H${x(5)}`,
    `V${y(7)}`,
    `H${x(2)}`,
    `V${y(5)}`,
    `H${x(0)}`,
    `V${y(2)}`,
    `H${x(2)}`,
    'Z'
  ].join(' ');
}

function pegMarkup(cx, cy, cell, radius, idPrefix, variant) {
  const x = (c) => fmt(cx + (c - 3.5) * cell);
  const y = (r) => fmt(cy + (r - 3.5) * cell);
  const parts = [];
  for (const hole of BOARD_HOLES) {
    const hx = x(hole.c);
    const hy = y(hole.r);
    if (hole.center) {
      parts.push(
        `<circle cx="${hx}" cy="${hy}" r="${fmt(radius * 1.32)}" fill="#03151a" stroke="url(#${idPrefix}-gold)" stroke-width="${fmt(radius * 0.34)}"/>`,
        `<circle cx="${hx}" cy="${hy}" r="${fmt(radius * 0.62)}" fill="none" stroke="url(#${idPrefix}-teal)" stroke-width="${fmt(radius * 0.2)}" opacity="0.8"/>`
      );
      continue;
    }
    if (variant === 'art' && hole.r === 3 && hole.c === 1) {
      parts.push(
        `<circle cx="${hx}" cy="${hy}" r="${fmt(radius * 1.42)}" fill="rgba(246,196,83,.3)"/>`,
        `<circle cx="${hx}" cy="${hy}" r="${fmt(radius)}" fill="url(#${idPrefix}-gold)" stroke="#fff3c4" stroke-width="${fmt(radius * 0.16)}"/>`,
        `<circle cx="${fmt(hx - radius * 0.3)}" cy="${fmt(hy - radius * 0.32)}" r="${fmt(radius * 0.26)}" fill="#fffdf0" opacity="0.8"/>`
      );
      continue;
    }
    if (variant === 'art' && hole.r === 3 && hole.c === 2) {
      parts.push(
        `<circle cx="${hx}" cy="${hy}" r="${fmt(radius)}" fill="url(#${idPrefix}-coral)" stroke="#ffe1d6" stroke-width="${fmt(radius * 0.14)}"/>`,
        `<circle cx="${fmt(hx - radius * 0.3)}" cy="${fmt(hy - radius * 0.32)}" r="${fmt(radius * 0.24)}" fill="#fff" opacity="0.65"/>`
      );
      continue;
    }
    parts.push(
      `<circle cx="${hx}" cy="${hy}" r="${fmt(radius)}" fill="url(#${idPrefix}-teal)" stroke="rgba(214,255,250,.5)" stroke-width="${fmt(radius * 0.12)}"/>`,
      `<circle cx="${fmt(hx - radius * 0.3)}" cy="${fmt(hy - radius * 0.32)}" r="${fmt(radius * 0.24)}" fill="#eafffc" opacity="0.6"/>`
    );
  }
  return parts.join('\n    ');
}

const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="pg-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="pg-art-glow" cx="50%" cy="42%" r="62%">
      <stop offset="0" stop-color="rgba(94,234,212,.34)"/>
      <stop offset="0.6" stop-color="rgba(94,234,212,.06)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="pg-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2a7672"/>
      <stop offset="0.55" stop-color="#104049"/>
      <stop offset="1" stop-color="#071f27"/>
    </linearGradient>
    <linearGradient id="pg-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="pg-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d6fffa"/>
      <stop offset="0.45" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="pg-art-coral" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe1d6"/>
      <stop offset="0.45" stop-color="#f87171"/>
      <stop offset="1" stop-color="#b91c1c"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#pg-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#pg-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="url(#pg-art-gold)" stroke-width="1.8" opacity="0.72"/>

  <!-- English cross board plate -->
  <path d="${crossPath(48, 48, 7.4)}" fill="url(#pg-art-board)" stroke="rgba(94,234,212,.55)" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="${crossPath(48, 48, 7.4)}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="0.6" stroke-linejoin="round"/>

  <!-- Pegs: one highlighted gold jumper, one coral jumped peg, empty centre -->
  <g>
    ${pegMarkup(48, 48, 7.4, 2.15, 'pg-art', 'art')}
  </g>

  <!-- Jump direction hint toward the centre -->
  <path d="M36.6 34.4 Q42 29.4 48 33.2" fill="none" stroke="url(#pg-art-gold)" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M46.2 29.6 L49 33.3 L44.4 33.8 Z" fill="url(#pg-art-gold)"/>

  <!-- Sparkles -->
  <g fill="url(#pg-art-gold)">
    <path d="M80 20l1.6 4.2L86 26l-4.4 1.8L80 32l-1.6-4.2L74 26l4.4-1.8z"/>
    <circle cx="14" cy="73" r="1.5" opacity="0.85"/>
    <circle cx="82" cy="76" r="1.1" opacity="0.7"/>
  </g>
</svg>`;

const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="pg-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.6" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="pg-mini-glow" cx="50%" cy="44%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.36)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="pg-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2a7672"/>
      <stop offset="0.55" stop-color="#104049"/>
      <stop offset="1" stop-color="#071f27"/>
    </linearGradient>
    <linearGradient id="pg-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="pg-mini-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d6fffa"/>
      <stop offset="0.45" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#pg-mini-bg)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#pg-mini-glow)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="none" stroke="url(#pg-mini-gold)" stroke-width="1.5" opacity="0.75"/>

  <path d="${crossPath(32, 32, 4.9)}" fill="url(#pg-mini-board)" stroke="rgba(94,234,212,.6)" stroke-width="1.1" stroke-linejoin="round"/>
  <g>
    ${pegMarkup(32, 32, 4.9, 1.42, 'pg-mini', 'mini')}
  </g>

  <path d="M50 14l1.2 3.1 3.1 1.2-3.1 1.2L50 22.6l-1.2-3.1-3.1-1.2 3.1-1.2z" fill="url(#pg-mini-gold)"/>
  <circle cx="13" cy="51" r="1.2" fill="#5eead4" opacity="0.85"/>
</svg>`;

export { art, mini };
export default { art, mini };
