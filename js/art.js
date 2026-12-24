// Inline game artwork shared by home tiles and lobby table previews.
export const GAME_ART = {
  'tic-tac-toe': `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="88" height="88" rx="20" fill="rgba(255,180,84,.06)"/>
      <g stroke="rgba(166,190,255,.34)" stroke-width="3.5" stroke-linecap="round">
        <path d="M32 12v72M64 12v72M12 32h72M12 64h72"/>
      </g>
      <g fill="none" stroke-width="5.5" stroke-linecap="round">
        <g stroke="#ffbe63">
          <path d="M8 8l16 16M24 8 8 24"/>
          <path d="M40 40l16 16M56 40 40 56"/>
          <path d="M72 72l16 16M88 72 72 88"/>
        </g>
        <g stroke="#5eead4">
          <circle cx="80" cy="16" r="9.5"/>
          <circle cx="16" cy="80" r="9.5"/>
        </g>
      </g>
    </svg>`,
  checkers: `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="art-chk-cream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff1d6"/>
          <stop offset="1" stop-color="#d9a45f"/>
        </linearGradient>
        <linearGradient id="art-chk-coral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ff9b8a"/>
          <stop offset="1" stop-color="#c43d49"/>
        </linearGradient>
        <clipPath id="art-chk-board"><rect x="8" y="8" width="80" height="80" rx="12"/></clipPath>
      </defs>
      <g clip-path="url(#art-chk-board)">
        <rect x="8" y="8" width="80" height="80" fill="#0d1830"/>
        <g fill="#22345c">
          <rect x="8" y="8" width="20" height="20"/><rect x="48" y="8" width="20" height="20"/>
          <rect x="28" y="28" width="20" height="20"/><rect x="68" y="28" width="20" height="20"/>
          <rect x="8" y="48" width="20" height="20"/><rect x="48" y="48" width="20" height="20"/>
          <rect x="28" y="68" width="20" height="20"/><rect x="68" y="68" width="20" height="20"/>
        </g>
        <g fill="url(#art-chk-coral)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="18" r="7.6"/><circle cx="78" cy="18" r="7.6"/>
          <circle cx="18" cy="38" r="7.6"/><circle cx="58" cy="38" r="7.6"/>
        </g>
        <g fill="url(#art-chk-cream)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="58" r="7.6"/><circle cx="78" cy="58" r="7.6"/>
          <circle cx="18" cy="78" r="7.6"/><circle cx="58" cy="78" r="7.6"/>
        </g>
        <g fill="none" stroke="rgba(0,0,0,.24)" stroke-width="1.4">
          <circle cx="38" cy="18" r="4.3"/><circle cx="78" cy="18" r="4.3"/>
          <circle cx="18" cy="38" r="4.3"/><circle cx="58" cy="38" r="4.3"/>
          <circle cx="38" cy="58" r="4.3"/><circle cx="78" cy="58" r="4.3"/>
          <circle cx="18" cy="78" r="4.3"/><circle cx="58" cy="78" r="4.3"/>
        </g>
      </g>
      <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
    </svg>`
};

export function gameArt(gameId) {
  return GAME_ART[gameId] || GAME_ART['tic-tac-toe'];
}

export function miniBoardSvg(gameId) {
  if (gameId === 'checkers') {
    const tiles = [];
    const pieces = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if ((r + c) % 2 === 0) continue;
        tiles.push(`<rect x="${c * 8}" y="${r * 8}" width="8" height="8" fill="#2a3764"/>`);
        const seat = r <= 2 ? 1 : r >= 5 ? 0 : null;
        if (seat !== null) {
          pieces.push(
            `<circle cx="${c * 8 + 4}" cy="${r * 8 + 4}" r="2.9" fill="${seat === 1 ? '#35d6c4' : '#f6c453'}" stroke="rgba(0,0,0,.35)" stroke-width=".5"/>`
          );
        }
      }
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="8" fill="#9aa7d0"/>${tiles.join('')}${pieces.join('')}</svg>`;
  }
  return `
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="8" fill="#121c3a"/>
      <g stroke="rgba(166,190,255,.35)" stroke-width="2.4" stroke-linecap="round">
        <path d="M21.3 8v48M42.7 8v48M8 21.3h48M8 42.7h48"/>
      </g>
      <g fill="none" stroke-width="3.6" stroke-linecap="round">
        <g stroke="#ffbe63"><path d="M6 6l10 10M16 6 6 16"/><path d="M27 27l10 10M37 27 27 37"/></g>
        <g stroke="#5eead4"><circle cx="53" cy="11" r="5.6"/><circle cx="11" cy="53" r="5.6"/></g>
      </g>
    </svg>`;
}
