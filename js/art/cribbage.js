// Cribbage artwork — inline SVG, Lodalite dark/teal/gold gem palette.
// Theme: a curved-lane cribbage board with pegged holes, gold/teal pegs,
// two tucked playing cards (5 and A = "fifteen") and a gold gem.

function playingCard(x, y, w, h, rotate, rank, suit, red) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const color = red ? '#c22a36' : '#16202c';
  return `<g transform="rotate(${rotate} ${cx} ${cy})">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.12}" fill="url(#cb-art-paper)" stroke="rgba(255,255,255,.75)" stroke-width="0.7"/>
    <text x="${x + w * 0.26}" y="${y + h * 0.29}" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="900" font-size="${h * 0.24}" fill="${color}">${rank}</text>
    <text x="${cx + w * 0.05}" y="${cy + h * 0.18}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${h * 0.38}" fill="${color}">${suit}</text>
  </g>`;
}

function peg(cx, cy, fill) {
  return `<g>
    <rect x="${cx - 1.4}" y="${cy - 10}" width="2.8" height="12" rx="1.4" fill="${fill}"/>
    <circle cx="${cx}" cy="${cy}" r="3.4" fill="${fill}" stroke="rgba(255,255,255,.55)" stroke-width="0.8"/>
  </g>`;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cb-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.5" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="cb-art-felt" cx="50%" cy="70%" r="65%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cb-art-paper" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e2dccb"/>
    </linearGradient>
    <linearGradient id="cb-art-board" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#1d6b73"/>
      <stop offset="0.55" stop-color="#124a54"/>
      <stop offset="1" stop-color="#0a2f38"/>
    </linearGradient>
    <linearGradient id="cb-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="cb-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b8fff5"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#1f9d90"/>
    </linearGradient>
    <clipPath id="cb-art-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>
  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#cb-art-bg)"/>
  <g clip-path="url(#cb-art-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#cb-art-felt)"/>
    <ellipse cx="48" cy="84" rx="36" ry="7" fill="rgba(2,10,14,.42)"/>
    ${playingCard(17, 10, 19, 27, -15, '5', '♥', true)}
    ${playingCard(29, 8, 19, 27, 9, 'A', '♠', false)}
    <g transform="rotate(-2 48 58)">
      <rect x="10" y="31" width="76" height="51" rx="11" fill="url(#cb-art-board)" stroke="rgba(246,196,83,.65)" stroke-width="1.4"/>
      <rect x="13" y="34" width="70" height="45" rx="8.5" fill="none" stroke="rgba(94,234,212,.22)" stroke-width="0.8"/>
      <path d="M21 42 C33 32, 43 48, 55 39 S75 38, 80 47" fill="none" stroke="rgba(4,20,24,.86)" stroke-width="3.3" stroke-linecap="round" stroke-dasharray="0.1 6.1"/>
      <path d="M21 55 C33 45, 43 61, 55 52 S75 51, 80 60" fill="none" stroke="rgba(4,20,24,.86)" stroke-width="3.3" stroke-linecap="round" stroke-dasharray="0.1 6.1"/>
      <path d="M21 68 C33 58, 43 74, 55 65 S75 64, 80 73" fill="none" stroke="rgba(4,20,24,.86)" stroke-width="3.3" stroke-linecap="round" stroke-dasharray="0.1 6.1"/>
      <path d="M58 39 l4.2 1.4 -1.4 4.2 -4.2 -1.4z" fill="url(#cb-art-gold)" opacity="0.9"/>
      ${peg(37, 40, 'url(#cb-art-gold)')}
      ${peg(67, 57, 'url(#cb-art-teal)')}
    </g>
    <g transform="rotate(45 77 23)">
      <rect x="71" y="17" width="12" height="12" rx="3.4" fill="url(#cb-art-gold)" stroke="rgba(255,244,204,.8)" stroke-width="0.9"/>
      <rect x="74" y="20" width="5" height="5" rx="1.4" fill="rgba(255,255,255,.25)"/>
    </g>
    <path d="M12 25 l1.4 3.3 3.3 1.4 -3.3 1.4 -1.4 3.3 -1.4 -3.3 -3.3 -1.4 3.3 -1.4z" fill="#f6c453" opacity="0.9"/>
    <path d="M76 78 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1z" fill="#5eead4" opacity="0.85"/>
    <path d="M12 72 C22 80, 36 82, 46 80" fill="none" stroke="rgba(246,196,83,.28)" stroke-width="1.3" stroke-linecap="round"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cb-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="cb-mini-paper" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e2dccb"/>
    </linearGradient>
    <linearGradient id="cb-mini-board" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#1d6b73"/>
      <stop offset="1" stop-color="#0a2f38"/>
    </linearGradient>
    <linearGradient id="cb-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="cb-mini-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b8fff5"/>
      <stop offset="1" stop-color="#1f9d90"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#cb-mini-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.2"/>
  <ellipse cx="32" cy="55" rx="23" ry="4.5" fill="rgba(2,10,14,.4)"/>
  <g transform="rotate(-10 21 24)">
    <rect x="13" y="12" width="14" height="20" rx="2.4" fill="url(#cb-mini-paper)" stroke="rgba(255,255,255,.75)" stroke-width="0.6"/>
    <text x="17" y="20" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="900" font-size="6.4" fill="#c22a36">5</text>
    <text x="21.5" y="27.5" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="8" fill="#c22a36">♥</text>
  </g>
  <g transform="translate(0 4)">
    <rect x="8" y="21" width="48" height="32" rx="8" fill="url(#cb-mini-board)" stroke="rgba(246,196,83,.6)" stroke-width="1.2"/>
    <path d="M15 29 C23 23, 29 33, 37 27 S49 27, 52 32" fill="none" stroke="rgba(4,20,24,.88)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0.1 4.8"/>
    <path d="M15 38 C23 32, 29 42, 37 36 S49 36, 52 41" fill="none" stroke="rgba(4,20,24,.88)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0.1 4.8"/>
    <path d="M15 47 C23 41, 29 51, 37 45 S49 45, 52 50" fill="none" stroke="rgba(4,20,24,.88)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0.1 4.8"/>
    <rect x="25.4" y="19" width="2.2" height="10" rx="1.1" fill="url(#cb-mini-gold)"/>
    <circle cx="26.5" cy="29" r="2.7" fill="url(#cb-mini-gold)" stroke="rgba(255,255,255,.55)" stroke-width="0.6"/>
    <rect x="44.2" y="29" width="2.2" height="10" rx="1.1" fill="url(#cb-mini-teal)"/>
    <circle cx="45.3" cy="39" r="2.7" fill="url(#cb-mini-teal)" stroke="rgba(255,255,255,.55)" stroke-width="0.6"/>
  </g>
  <g transform="rotate(45 51 13)">
    <rect x="47" y="9" width="8" height="8" rx="2.2" fill="url(#cb-mini-gold)" stroke="rgba(255,244,204,.8)" stroke-width="0.7"/>
  </g>
  <path d="M9 48 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#f6c453" opacity="0.9"/>
</svg>`;

export default { art, mini };
