// Go artwork — Lodalite dark/teal/gold palette with obsidian and pearl stones
// on a 9x9 grid with star points.

function fmt(value) {
  return Number(value.toFixed(2)).toString();
}

function gridLines(x0, y0, span, n, strokeWidth) {
  const step = span / (n - 1);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const p = x0 + i * step;
    out += `<line x1="${fmt(p)}" y1="${fmt(y0)}" x2="${fmt(p)}" y2="${fmt(y0 + span)}" stroke="rgba(246,196,83,.55)" stroke-width="${strokeWidth}"/>`;
    out += `<line x1="${fmt(x0)}" y1="${fmt(p)}" x2="${fmt(x0 + span)}" y2="${fmt(p)}" stroke="rgba(246,196,83,.55)" stroke-width="${strokeWidth}"/>`;
  }
  return out;
}

function starPoints(x0, y0, span, n, radius, color) {
  const step = span / (n - 1);
  const pts = [
    [2, 2],
    [2, n - 3],
    [Math.floor(n / 2), Math.floor(n / 2)],
    [n - 3, 2],
    [n - 3, n - 3]
  ];
  let out = '';
  for (const [r, c] of pts) {
    const cx = x0 + c * step;
    const cy = y0 + r * step;
    out += `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${radius}" fill="${color}"/>`;
  }
  return out;
}

function stone(cx, cy, radius, seat, idPrefix) {
  const fill = seat === 0 ? `url(#${idPrefix}-black)` : `url(#${idPrefix}-white)`;
  const stroke = seat === 0 ? '#f6c453' : '#5eead4';
  return `<g>
    <ellipse cx="${fmt(cx)}" cy="${fmt(cy + radius * 0.4)}" rx="${fmt(radius * 0.9)}" ry="${fmt(radius * 0.36)}" fill="rgba(2,6,16,.4)"/>
    <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(radius)}" fill="${fill}" stroke="${stroke}" stroke-width="${fmt(radius * 0.14)}"/>
    <circle cx="${fmt(cx - radius * 0.28)}" cy="${fmt(cy - radius * 0.3)}" r="${fmt(radius * 0.3)}" fill="rgba(255,255,255,${seat === 0 ? 0.2 : 0.55})"/>
  </g>`;
}

const artStones = [
  [2, 2, 0],
  [3, 3, 1],
  [4, 4, 0],
  [5, 4, 1],
  [6, 5, 0],
  [2, 5, 1],
  [3, 6, 0],
  [5, 2, 1],
  [6, 2, 1],
  [6, 6, 0],
  [4, 2, 0],
  [5, 6, 1]
];

const miniStones = [
  [1, 1, 0],
  [2, 2, 1],
  [3, 3, 0],
  [2, 3, 1],
  [4, 4, 0],
  [4, 2, 1],
  [1, 4, 0]
];

const artX0 = 18;
const artY0 = 18;
const artSpan = 60;
const artStep = artSpan / 8;

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="go-art-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6157"/>
      <stop offset="0.55" stop-color="#103f3d"/>
      <stop offset="1" stop-color="#081e27"/>
    </linearGradient>
    <radialGradient id="go-art-black" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#435072"/>
      <stop offset="0.5" stop-color="#171f36"/>
      <stop offset="1" stop-color="#060a14"/>
    </radialGradient>
    <radialGradient id="go-art-white" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.6" stop-color="#e8eefc"/>
      <stop offset="1" stop-color="#b4c3e4"/>
    </radialGradient>
    <clipPath id="go-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#go-art-board)"/>
  <g clip-path="url(#go-art-clip)">
    ${gridLines(artX0, artY0, artSpan, 9, 0.8)}
    ${starPoints(artX0, artY0, artSpan, 9, 1.15, 'rgba(246,196,83,.9)')}
    ${artStones
      .map(([r, c, seat]) =>
        stone(artX0 + c * artStep, artY0 + r * artStep, 3.15, seat, 'go-art')
      )
      .join('')}
    <rect x="8" y="8" width="80" height="80" fill="none" stroke="rgba(94,234,212,.18)" stroke-width="1"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const miniX0 = 14;
const miniY0 = 14;
const miniSpan = 36;
const miniStep = miniSpan / 8;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="go-mini-board" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6157"/>
      <stop offset="1" stop-color="#081e27"/>
    </linearGradient>
    <radialGradient id="go-mini-black" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#435072"/>
      <stop offset="1" stop-color="#060a14"/>
    </radialGradient>
    <radialGradient id="go-mini-white" cx="34%" cy="28%" r="80%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#b4c3e4"/>
    </radialGradient>
    <clipPath id="go-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#go-mini-board)"/>
  <g clip-path="url(#go-mini-clip)">
    ${gridLines(miniX0, miniY0, miniSpan, 9, 0.7)}
    ${starPoints(miniX0, miniY0, miniSpan, 9, 1, 'rgba(246,196,83,.9)')}
    ${miniStones
      .map(([r, c, seat]) =>
        stone(miniX0 + c * miniStep, miniY0 + r * miniStep, 2.7, seat, 'go-mini')
      )
      .join('')}
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
