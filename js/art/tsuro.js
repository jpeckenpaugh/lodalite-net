// Tsuro artwork — inline SVG strings, Lodalite dark/teal/gold gem palette.

const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="tsuro-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#153543"/>
      <stop offset="0.55" stop-color="#0a1b26"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <linearGradient id="tsuro-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e6fffb"/>
      <stop offset="0.45" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="tsuro-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff8e1"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a620c"/>
    </linearGradient>
    <radialGradient id="tsuro-art-pawn-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.35" stop-color="#7df3e1"/>
      <stop offset="0.75" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="tsuro-art-pawn-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.35" stop-color="#ffe6a3"/>
      <stop offset="0.75" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#tsuro-art-bg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.24"/>
  <rect x="12" y="12" width="72" height="72" rx="8" fill="#0b2029" stroke="#5eead4" stroke-opacity="0.4"/>
  <g stroke="#9fd8d4" stroke-opacity="0.2" stroke-width="1">
    <path d="M36 12 V84"/>
    <path d="M60 12 V84"/>
    <path d="M12 36 H84"/>
    <path d="M12 60 H84"/>
  </g>
  <g fill="none" stroke-linecap="round" stroke-width="3">
    <path d="M24 12 C 24 30, 50 34, 60 36" stroke="#86f2e2"/>
    <path d="M40 36 C 52 42, 60 46, 84 46" stroke="#86f2e2" stroke-opacity="0.85"/>
    <path d="M12 24 C 26 26, 26 52, 12 58" stroke="#dff6f2"/>
    <path d="M36 40 C 44 62, 62 66, 72 84" stroke="#dff6f2"/>
    <path d="M60 24 C 72 30, 72 50, 78 58" stroke="#ffd97a"/>
    <path d="M72 60 C 62 72, 46 74, 36 84" stroke="#ffd97a" stroke-opacity="0.85"/>
    <path d="M38 60 C 48 58, 52 52, 60 60" stroke="#ffe6a3"/>
    <path d="M24 36 C 30 46, 20 62, 32 72" stroke="#ffe6a3" stroke-opacity="0.85"/>
  </g>
  <g fill="#0a1b26" stroke="#5eead4" stroke-opacity="0.35" stroke-width="1">
    <circle cx="36" cy="36" r="2.2"/>
    <circle cx="60" cy="36" r="2.2"/>
    <circle cx="60" cy="60" r="2.2"/>
    <circle cx="36" cy="60" r="2.2"/>
  </g>
  <g>
    <circle cx="24" cy="14" r="7" fill="#04141a" opacity="0.55"/>
    <circle cx="24" cy="12.4" r="6.2" fill="url(#tsuro-art-pawn-teal)" stroke="#e6fffb" stroke-width="1.1"/>
    <circle cx="22.1" cy="10.2" r="1.9" fill="#ffffff" opacity="0.6"/>
  </g>
  <g>
    <circle cx="74" cy="82" r="7" fill="#04141a" opacity="0.55"/>
    <circle cx="74" cy="80.4" r="6.2" fill="url(#tsuro-art-pawn-gold)" stroke="#fff8e1" stroke-width="1.1"/>
    <circle cx="72.1" cy="78.2" r="1.9" fill="#ffffff" opacity="0.6"/>
  </g>
  <path d="M18 12 H78" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="tsuro-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#153543"/>
      <stop offset="1" stop-color="#061119"/>
    </linearGradient>
    <radialGradient id="tsuro-mini-teal" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#f0fffc"/>
      <stop offset="0.4" stop-color="#7df3e1"/>
      <stop offset="0.8" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0b5e57"/>
    </radialGradient>
    <radialGradient id="tsuro-mini-gold" cx="0.34" cy="0.28" r="0.8">
      <stop offset="0" stop-color="#fffdf3"/>
      <stop offset="0.4" stop-color="#ffe6a3"/>
      <stop offset="0.8" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#7a4c08"/>
    </radialGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#tsuro-mini-bg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <rect x="9" y="9" width="46" height="46" rx="6" fill="#0b2029" stroke="#5eead4" stroke-opacity="0.4"/>
  <g stroke="#9fd8d4" stroke-opacity="0.22" stroke-width="1">
    <path d="M32 9 V55"/>
    <path d="M9 32 H55"/>
  </g>
  <g fill="none" stroke-linecap="round" stroke-width="2.4">
    <path d="M16 9 C 16 22, 30 24, 40 26" stroke="#86f2e2"/>
    <path d="M9 18 C 20 22, 20 42, 9 46" stroke="#dff6f2"/>
    <path d="M32 30 C 40 44, 48 46, 55 44" stroke="#ffd97a"/>
    <path d="M42 43 C 34 50, 26 52, 22 55" stroke="#ffe6a3"/>
  </g>
  <circle cx="16" cy="11" r="4.8" fill="#04141a" opacity="0.5"/>
  <circle cx="16" cy="9.8" r="4.2" fill="url(#tsuro-mini-teal)" stroke="#e6fffb" stroke-width="0.9"/>
  <circle cx="49" cy="54" r="4.8" fill="#04141a" opacity="0.5"/>
  <circle cx="49" cy="52.8" r="4.2" fill="url(#tsuro-mini-gold)" stroke="#fff8e1" stroke-width="0.9"/>
</svg>`;

export { art, mini };
export default { art, mini };
