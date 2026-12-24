// Backgammon artwork: full home/lobby tile SVG and lobby mini SVG.
// Dark felt board with alternating teal/gold points, gold and teal checkers,
// a central bar and a pair of ivory dice.

function artTriangles(x0, x1, top, bottom, cols, colorA, colorB) {
  const mid = (x0 + x1) / 2;
  const gap = (mid - 2 - x0) / cols;
  const starts = [x0, mid + 2];
  let out = '';
  for (let side = 0; side < 2; side += 1) {
    const start = starts[side];
    for (let i = 0; i < cols; i += 1) {
      const x = start + i * gap;
      const fill = i % 2 === 0 ? colorA : colorB;
      const center = x + gap / 2;
      const points = top
        ? `${x},${top} ${x + gap},${top} ${center},${bottom}`
        : `${center},${top} ${x},${bottom} ${x + gap},${bottom}`;
      out += `<polygon points="${points}" fill="${fill}"/>`;
    }
  }
  return out;
}

function artChecker(cx, cy, r, seat) {
  const fill = seat === 0 ? '#f6c453' : '#5eead4';
  const hi = seat === 0 ? '#fff1bd' : '#d9fff8';
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#0a1124" stroke-width=".8"/>` +
    `<circle cx="${cx - r * 0.3}" cy="${cy - r * 0.3}" r="${r * 0.32}" fill="${hi}" opacity=".75"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.72}" fill="none" stroke="rgba(10,17,36,.28)" stroke-width=".5"/>`
  );
}

function artDie(x, y, size, face) {
  const pips = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]]
  }[face];
  const unit = size / 3;
  let out =
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.22}" fill="#f5e9cb" stroke="#0a1124" stroke-width=".9"/>`;
  for (const [gx, gy] of pips) {
    out += `<circle cx="${x + unit * (gx + 0.5)}" cy="${y + unit * (gy + 0.5)}" r="${size * 0.09}" fill="#1a2238"/>`;
  }
  return out;
}

const ART_POINTS =
  artTriangles(12, 84, 11, 39, 6, '#2f8f8a', '#c99a45') +
  artTriangles(12, 84, 39, 67, 6, '#c99a45', '#2f8f8a');

const ART_CHECKERS = [
  // Seat 0: five checkers on the 6-point, two on the 24-point.
  artChecker(52.8, 63, 2.6, 0),
  artChecker(52.8, 58.4, 2.6, 0),
  artChecker(52.8, 53.8, 2.6, 0),
  artChecker(52.8, 49.2, 2.6, 0),
  artChecker(52.8, 44.6, 2.6, 0),
  artChecker(81.2, 15, 2.6, 0),
  artChecker(81.2, 20.4, 2.6, 0),
  // Seat 1: five checkers on the 19-point, two on the 1-point.
  artChecker(52.8, 15, 2.6, 1),
  artChecker(52.8, 20.4, 2.6, 1),
  artChecker(52.8, 25.8, 2.6, 1),
  artChecker(52.8, 31.2, 2.6, 1),
  artChecker(52.8, 36.6, 2.6, 1),
  artChecker(81.2, 63, 2.6, 1),
  artChecker(81.2, 57.6, 2.6, 1)
].join('');

export const art = `<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
  <rect x="8" y="8" width="80" height="80" rx="14" fill="#101a36"/>
  <rect x="8" y="8" width="80" height="80" rx="14" fill="none" stroke="rgba(166,190,255,.32)" stroke-width="1.6"/>
  <rect x="11" y="10" width="74" height="58" rx="8" fill="#1a2748" stroke="rgba(246,196,83,.55)" stroke-width="1.2"/>
  ${ART_POINTS}
  <rect x="43" y="12" width="4" height="54" fill="#0b1226" stroke="rgba(246,196,83,.35)" stroke-width=".7"/>
  ${ART_CHECKERS}
  ${artDie(24, 72, 13, 5)}
  ${artDie(41, 72, 13, 2)}
  <circle cx="66" cy="78.5" r="5.5" fill="rgba(94,234,212,.12)" stroke="rgba(94,234,212,.45)" stroke-width="1"/>
  <text x="66" y="81.3" text-anchor="middle" font-size="6.5" font-weight="800" fill="#9ff7ea" font-family="'Nunito','Segoe UI',sans-serif">BG</text>
</svg>`;

const MINI_POINTS =
  artTriangles(8, 55.5, 9, 26, 6, '#2f8f8a', '#c99a45') +
  artTriangles(8, 55.5, 26, 43, 6, '#c99a45', '#2f8f8a');

const MINI_CHECKERS = [
  artChecker(51.8, 11.8, 1.9, 0),
  artChecker(51.8, 15.4, 1.9, 0),
  artChecker(33.8, 40.2, 1.9, 0),
  artChecker(33.8, 36.6, 1.9, 0),
  artChecker(33.8, 11.8, 1.9, 1),
  artChecker(33.8, 15.4, 1.9, 1),
  artChecker(51.8, 40.2, 1.9, 1),
  artChecker(51.8, 36.6, 1.9, 1)
].join('');

export const mini = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <rect x="4" y="4" width="56" height="56" rx="11" fill="#101a36"/>
  <rect x="4" y="4" width="56" height="56" rx="11" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.3"/>
  <rect x="7" y="7" width="50" height="39" rx="5" fill="#1a2748" stroke="rgba(246,196,83,.5)" stroke-width="1"/>
  ${MINI_POINTS}
  <rect x="28.5" y="8.5" width="3" height="36" fill="#0b1226" stroke="rgba(246,196,83,.3)" stroke-width=".6"/>
  ${MINI_CHECKERS}
  ${artDie(19, 48, 9, 4)}
  ${artDie(30, 48, 9, 6)}
  <circle cx="47" cy="53" r="4" fill="rgba(94,234,212,.14)" stroke="rgba(94,234,212,.4)" stroke-width=".8"/>
  <path d="M45 53l1.5 1.5L49.5 51" fill="none" stroke="#9ff7ea" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
