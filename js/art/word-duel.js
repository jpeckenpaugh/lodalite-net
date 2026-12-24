// Word Duel artwork — inline SVG, Lodalite dark/teal/gold palette, no external
// assets. Theme: a crossword board with gold "WORD" tiles crossing teal
// "DUEL" tiles on a shared D, plus a small duel spark.

function r2(n) {
  return Number(Number(n).toFixed(2));
}

function tile(x, y, size, letter, points, kind, prefix) {
  const fill = kind === 'teal' ? `url(#${prefix}-teal)` : `url(#${prefix}-gold)`;
  const stroke = kind === 'teal' ? 'rgba(215,255,249,.7)' : 'rgba(255,246,214,.7)';
  const color = kind === 'teal' ? '#062a28' : '#241b08';
  const radius = r2(size * 0.22);
  const fontSize = r2(size * 0.64);
  const pointSize = r2(size * 0.27);
  const cx = r2(x + size / 2);
  const cy = r2(y + size / 2 + fontSize * 0.03);
  const px = r2(x + size - size * 0.2);
  const py = r2(y + size - size * 0.14);
  const shadowY = r2(y + size * 0.13);
  return (
    `<rect x="${r2(x)}" y="${shadowY}" width="${r2(size)}" height="${r2(size)}" rx="${radius}" fill="rgba(1,8,14,.45)"/>` +
    `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(size)}" height="${r2(size)}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${r2(size * 0.08)}"/>` +
    `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800" font-size="${fontSize}" fill="${color}">${letter}</text>` +
    `<text x="${px}" y="${py}" text-anchor="end" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800" font-size="${pointSize}" fill="${color}" opacity="0.72">${points}</text>`
  );
}

function artTiles() {
  const size = 11;
  const step = 13;
  const x0 = 18;
  const y0 = 34;
  const wordX = [x0, x0 + step, x0 + 2 * step, x0 + 3 * step];
  const wordLetters = ['W', 'O', 'R', 'D'];
  const wordPoints = [4, 1, 1, 2];
  const duelX = wordX[3];
  const duelY = [y0, y0 + step, y0 + 2 * step, y0 + 3 * step];
  const duelLetters = ['D', 'U', 'E', 'L'];
  const duelPoints = [2, 1, 1, 1];
  let out = '';
  for (let i = 0; i < 3; i += 1) {
    out += tile(wordX[i], y0, size, wordLetters[i], wordPoints[i], 'gold', 'wd-art');
  }
  for (let i = 0; i < 4; i += 1) {
    const kind = i === 0 ? 'gold' : 'teal';
    out += tile(duelX, duelY[i], size, duelLetters[i], duelPoints[i], kind, 'wd-art');
  }
  return out;
}

function miniTiles() {
  const size = 8;
  const step = 9;
  const x0 = 11;
  const y0 = 22;
  const wordX = [x0, x0 + step, x0 + 2 * step, x0 + 3 * step];
  const wordLetters = ['W', 'O', 'R', 'D'];
  const wordPoints = [4, 1, 1, 2];
  const duelX = wordX[3];
  const duelY = [y0, y0 + step, y0 + 2 * step, y0 + 3 * step];
  const duelLetters = ['D', 'U', 'E', 'L'];
  const duelPoints = [2, 1, 1, 1];
  let out = '';
  for (let i = 0; i < 3; i += 1) {
    out += tile(wordX[i], y0, size, wordLetters[i], wordPoints[i], 'gold', 'wd-mini');
  }
  for (let i = 0; i < 4; i += 1) {
    const kind = i === 0 ? 'gold' : 'teal';
    out += tile(duelX, duelY[i], size, duelLetters[i], duelPoints[i], kind, 'wd-mini');
  }
  return out;
}

function gridLines() {
  let out = '';
  for (let i = 1; i < 7; i += 1) {
    const p = r2(12 + i * 12);
    out += `<line x1="12" y1="${p}" x2="84" y2="${p}" stroke="rgba(236,219,170,.08)" stroke-width="0.7"/>`;
    out += `<line x1="${p}" y1="12" x2="${p}" y2="84" stroke="rgba(236,219,170,.08)" stroke-width="0.7"/>`;
  }
  return out;
}

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="wd-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15505a"/>
      <stop offset="0.55" stop-color="#0c2c38"/>
      <stop offset="1" stop-color="#06141f"/>
    </linearGradient>
    <linearGradient id="wd-art-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff0bd"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c08a24"/>
    </linearGradient>
    <linearGradient id="wd-art-teal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d9fff8"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#1f9d92"/>
    </linearGradient>
    <radialGradient id="wd-art-glow" cx="30%" cy="22%" r="80%">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="wd-art-clip"><rect x="6" y="6" width="84" height="84" rx="17"/></clipPath>
  </defs>
  <rect x="6" y="6" width="84" height="84" rx="17" fill="url(#wd-art-bg)"/>
  <g clip-path="url(#wd-art-clip)">
    <rect x="6" y="6" width="84" height="84" fill="url(#wd-art-glow)"/>
    ${gridLines()}
    <rect x="12" y="12" width="72" height="72" rx="9" fill="none" stroke="rgba(246,196,83,.3)" stroke-width="1"/>
    ${artTiles()}
    <path d="M80 24 l1.5 3.8 3.8 1.5 -3.8 1.5 -1.5 3.8 -1.5 -3.8 -3.8 -1.5 3.8 -1.5z" fill="#f6c453" opacity="0.9"/>
    <path d="M14 74 l1.1 2.8 2.8 1.1 -2.8 1.1 -1.1 2.8 -1.1 -2.8 -2.8 -1.1 2.8 -1.1z" fill="#5eead4" opacity="0.78"/>
  </g>
  <rect x="6.5" y="6.5" width="83" height="83" rx="16.5" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="wd-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15505a"/>
      <stop offset="0.55" stop-color="#0c2c38"/>
      <stop offset="1" stop-color="#06141f"/>
    </linearGradient>
    <linearGradient id="wd-mini-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff0bd"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c08a24"/>
    </linearGradient>
    <linearGradient id="wd-mini-teal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d9fff8"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#1f9d92"/>
    </linearGradient>
    <clipPath id="wd-mini-clip"><rect x="4" y="4" width="56" height="56" rx="13"/></clipPath>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#wd-mini-bg)"/>
  <g clip-path="url(#wd-mini-clip)">
    <rect x="8" y="8" width="48" height="48" rx="6" fill="none" stroke="rgba(246,196,83,.28)" stroke-width="0.9"/>
    ${miniTiles()}
    <path d="M52 16 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1z" fill="#f6c453" opacity="0.9"/>
  </g>
  <rect x="4.5" y="4.5" width="55" height="55" rx="12.5" fill="none" stroke="rgba(246,196,83,.48)" stroke-width="1.5"/>
</svg>`;

export default { art, mini };
