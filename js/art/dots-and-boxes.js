// Dots and Boxes artwork — inline SVG strings, no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Dots and Boxes">
  <defs>
    <linearGradient id="dabBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="1" stop-color="#07131b"/>
    </linearGradient>
    <linearGradient id="dabTeal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7df3e1"/>
      <stop offset="1" stop-color="#2dd4bf"/>
    </linearGradient>
    <linearGradient id="dabGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a3"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
    <radialGradient id="dabDot" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.6" stop-color="#a9ece4"/>
      <stop offset="1" stop-color="#4e9c96"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#dabBg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.28"/>
  <rect x="34" y="18" width="28" height="28" rx="6" fill="url(#dabTeal)" fill-opacity="0.34" stroke="#5eead4" stroke-opacity="0.75"/>
  <rect x="62" y="46" width="28" height="28" rx="6" fill="url(#dabGold)" fill-opacity="0.32" stroke="#f6c453" stroke-opacity="0.8"/>
  <g stroke="#5eead4" stroke-opacity="0.85" stroke-width="3.2" stroke-linecap="round">
    <path d="M20 18 H48"/>
    <path d="M18 46 H34"/>
    <path d="M20 18 V46"/>
    <path d="M48 18 V46"/>
    <path d="M34 46 V74"/>
  </g>
  <g stroke="#f6c453" stroke-opacity="0.9" stroke-width="3.2" stroke-linecap="round">
    <path d="M62 46 H90"/>
    <path d="M90 46 V74"/>
    <path d="M62 74 H90"/>
    <path d="M62 46 V74"/>
    <path d="M48 46 H62"/>
  </g>
  <g stroke="#9fd8d4" stroke-opacity="0.45" stroke-width="3.2" stroke-linecap="round">
    <path d="M48 46 V74"/>
    <path d="M20 74 H34"/>
    <path d="M48 74 H62"/>
  </g>
  <g fill="url(#dabDot)">
    <circle cx="20" cy="18" r="4"/>
    <circle cx="48" cy="18" r="4"/>
    <circle cx="76" cy="18" r="4"/>
    <circle cx="20" cy="46" r="4"/>
    <circle cx="48" cy="46" r="4"/>
    <circle cx="76" cy="46" r="4"/>
    <circle cx="20" cy="74" r="4"/>
    <circle cx="48" cy="74" r="4"/>
    <circle cx="76" cy="74" r="4"/>
  </g>
  <g fill="#fff7dc" font-family="system-ui, sans-serif" font-size="15" font-weight="800" text-anchor="middle">
    <text x="48" y="38">S</text>
    <text x="76" y="66">G</text>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Dots and Boxes">
  <defs>
    <linearGradient id="dabMiniBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123240"/>
      <stop offset="1" stop-color="#07131b"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#dabMiniBg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <rect x="12" y="12" width="20" height="20" rx="4" fill="#2dd4bf" fill-opacity="0.36" stroke="#7df3e1" stroke-opacity="0.8"/>
  <rect x="32" y="32" width="20" height="20" rx="4" fill="#f6c453" fill-opacity="0.34" stroke="#ffe6a3" stroke-opacity="0.85"/>
  <g stroke="#7df3e1" stroke-width="2.6" stroke-linecap="round">
    <path d="M12 12 H32"/>
    <path d="M12 12 V32"/>
    <path d="M32 12 V32"/>
  </g>
  <g stroke="#f6c453" stroke-width="2.6" stroke-linecap="round">
    <path d="M32 32 H52"/>
    <path d="M52 32 V52"/>
    <path d="M32 52 H52"/>
    <path d="M32 32 V52"/>
  </g>
  <g stroke="#9fd8d4" stroke-opacity="0.5" stroke-width="2.6" stroke-linecap="round">
    <path d="M12 32 H32"/>
    <path d="M12 52 H32"/>
    <path d="M12 32 V52"/>
    <path d="M32 52 H32.01"/>
  </g>
  <g fill="#e9fffb">
    <circle cx="12" cy="12" r="3"/>
    <circle cx="32" cy="12" r="3"/>
    <circle cx="52" cy="12" r="3"/>
    <circle cx="12" cy="32" r="3"/>
    <circle cx="32" cy="32" r="3"/>
    <circle cx="52" cy="32" r="3"/>
    <circle cx="12" cy="52" r="3"/>
    <circle cx="32" cy="52" r="3"/>
    <circle cx="52" cy="52" r="3"/>
  </g>
</svg>`;

export default { art, mini };
