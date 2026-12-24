// Mancala artwork — Lodalite dark/teal/gold palette: carved board, 6+6 pits,
// twin stores and glowing gem stones.

function stonesInPit(cx, cy, count, seat, dotR, prefix) {
  const offsets = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1]
  ];
  let out = '';
  const shown = Math.min(count, 5);
  for (let i = 0; i < shown; i += 1) {
    const dx = offsets[i][0] * dotR * 1.55;
    const dy = offsets[i][1] * dotR * 1.35;
    const fill = seat === 0 ? `url(#${prefix}-gold)` : `url(#${prefix}-teal)`;
    out += `<circle cx="${(cx + dx).toFixed(2)}" cy="${(cy + dy).toFixed(2)}" r="${dotR}" fill="${fill}"/>`;
  }
  return out;
}

function buildBoard(prefix, board, storeL, storeR, pitArea, dotR = 1.18) {
  let out = '';
  // Left store (seat 1, teal) and right store (seat 0, gold).
  out += `<rect x="${storeL.x}" y="${storeL.y}" width="${storeL.w}" height="${storeL.h}" rx="${storeL.rx}" fill="url(#${prefix}-recess)" stroke="rgba(94,234,212,.55)" stroke-width="1.4"/>`;
  out += `<rect x="${storeR.x}" y="${storeR.y}" width="${storeR.w}" height="${storeR.h}" rx="${storeR.rx}" fill="url(#${prefix}-recess)" stroke="rgba(246,196,83,.6)" stroke-width="1.4"/>`;
  if (storeL.stones) {
    out += stonesInPit(storeL.x + storeL.w / 2, storeL.y + storeL.h * 0.34, 3, 1, dotR, prefix);
    out += stonesInPit(storeL.x + storeL.w / 2, storeL.y + storeL.h * 0.66, 2, 1, dotR, prefix);
  }
  if (storeR.stones) {
    out += stonesInPit(storeR.x + storeR.w / 2, storeR.y + storeR.h * 0.62, 3, 0, dotR, prefix);
    out += stonesInPit(storeR.x + storeR.w / 2, storeR.y + storeR.h * 0.3, 2, 0, dotR, prefix);
  }
  return out;
}

function buildPits(prefix, pitArea, dotR) {
  const { x, y, w, h, rows, cols, gap, rowGap } = pitArea;
  const pitW = (w - gap * (cols - 1)) / cols;
  const pitH = (h - rowGap * (rows - 1)) / rows;
  const countsTop = [4, 3, 2, 1, 3, 2];
  const countsBottom = [3, 2, 4, 2, 1, 4];
  let out = '';
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const px = x + c * (pitW + gap);
      const py = y + r * (pitH + rowGap);
      const seat = r === 0 ? 1 : 0;
      out += `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pitW.toFixed(2)}" height="${pitH.toFixed(2)}" rx="${(pitH * 0.44).toFixed(2)}" fill="url(#${prefix}-recess)" stroke="rgba(3,12,20,.85)" stroke-width="1"/>`;
      out += `<ellipse cx="${(px + pitW / 2).toFixed(2)}" cy="${(py + pitH * 0.32).toFixed(2)}" rx="${(pitW * 0.32).toFixed(2)}" ry="${(pitH * 0.16).toFixed(2)}" fill="rgba(0,0,0,.35)"/>`;
      const count = r === 0 ? countsTop[c] : countsBottom[c];
      out += stonesInPit(px + pitW / 2, py + pitH / 2, count, seat, dotR, prefix);
    }
  }
  return out;
}

const artStores = buildBoard(
  'mc-art',
  { x: 7, y: 24, w: 82, h: 48 },
  { x: 11, y: 29, w: 10, h: 38, rx: 5, stones: true },
  { x: 75, y: 29, w: 10, h: 38, rx: 5, stones: true }
);

const artPits = buildPits('mc-art', {
  x: 24.5,
  y: 29,
  w: 47,
  h: 38,
  rows: 2,
  cols: 6,
  gap: 1.5,
  rowGap: 2.5
}, 1.18);

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="mc-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a5b52"/>
      <stop offset="0.55" stop-color="#0f3838"/>
      <stop offset="1" stop-color="#0a2230"/>
    </linearGradient>
    <linearGradient id="mc-art-rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#8c6218"/>
    </linearGradient>
    <radialGradient id="mc-art-recess" cx="50%" cy="34%" r="80%">
      <stop offset="0" stop-color="#0c2530"/>
      <stop offset="0.7" stop-color="#06141e"/>
      <stop offset="1" stop-color="#0a2128"/>
    </radialGradient>
    <radialGradient id="mc-art-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff0bd"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9c6c18"/>
    </radialGradient>
    <radialGradient id="mc-art-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#dcfff9"/>
      <stop offset="0.5" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#157a70"/>
    </radialGradient>
  </defs>
  <rect x="6" y="22" width="84" height="52" rx="14" fill="url(#mc-art-board)"/>
  <rect x="6" y="22" width="84" height="52" rx="14" fill="none" stroke="url(#mc-art-rim)" stroke-width="2"/>
  <rect x="10" y="26" width="76" height="44" rx="10" fill="none" stroke="rgba(94,234,212,.18)" stroke-width="1"/>
  ${artStores}
  ${artPits}
  <path d="M22 16h52" stroke="rgba(246,196,83,.55)" stroke-width="2" stroke-linecap="round"/>
  <circle cx="19" cy="16" r="2.2" fill="#f6c453"/>
  <circle cx="77" cy="16" r="2.2" fill="#5eead4"/>
  <path d="M26 80h44" stroke="rgba(94,234,212,.35)" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

const miniPits = buildPits('mc-mini', {
  x: 17,
  y: 24,
  w: 30,
  h: 24,
  rows: 2,
  cols: 6,
  gap: 1,
  rowGap: 2
}, 0.78);

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="mc-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a5b52"/>
      <stop offset="1" stop-color="#0a2230"/>
    </linearGradient>
    <radialGradient id="mc-mini-recess" cx="50%" cy="34%" r="80%">
      <stop offset="0" stop-color="#0c2530"/>
      <stop offset="1" stop-color="#06141e"/>
    </radialGradient>
    <radialGradient id="mc-mini-gold" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#fff0bd"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9c6c18"/>
    </radialGradient>
    <radialGradient id="mc-mini-teal" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#dcfff9"/>
      <stop offset="0.5" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#157a70"/>
    </radialGradient>
  </defs>
  <rect x="4" y="14" width="56" height="38" rx="10" fill="url(#mc-mini-board)"/>
  <rect x="4" y="14" width="56" height="38" rx="10" fill="none" stroke="rgba(246,196,83,.65)" stroke-width="1.8"/>
  <rect x="7" y="18" width="7" height="30" rx="3.5" fill="url(#mc-mini-recess)" stroke="rgba(94,234,212,.55)" stroke-width="1"/>
  <rect x="50" y="18" width="7" height="30" rx="3.5" fill="url(#mc-mini-recess)" stroke="rgba(246,196,83,.6)" stroke-width="1"/>
  <circle cx="10.5" cy="26" r="1.4" fill="url(#mc-mini-teal)"/>
  <circle cx="10.5" cy="31" r="1.4" fill="url(#mc-mini-teal)"/>
  <circle cx="10.5" cy="40" r="1.4" fill="url(#mc-mini-teal)"/>
  <circle cx="53.5" cy="24" r="1.4" fill="url(#mc-mini-gold)"/>
  <circle cx="53.5" cy="36" r="1.4" fill="url(#mc-mini-gold)"/>
  <circle cx="53.5" cy="41" r="1.4" fill="url(#mc-mini-gold)"/>
  ${miniPits}
  <path d="M17 9h30" stroke="rgba(246,196,83,.6)" stroke-width="2" stroke-linecap="round"/>
  <circle cx="14" cy="9" r="1.8" fill="#f6c453"/>
  <circle cx="50" cy="9" r="1.8" fill="#5eead4"/>
</svg>`;
