// Love Letter artwork — inline SVG in the Lodalite dark/teal/gold gem palette.
// Theme: a sealed love-letter envelope with a rose-gold wax heart, fanned
// playing cards and tiny court sparkles.

const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ll-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15505d"/>
      <stop offset="0.55" stop-color="#0a2a34"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="ll-glow" cx="50%" cy="46%" r="60%">
      <stop offset="0" stop-color="#2a8f8a" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ll-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff0b8"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b9801a"/>
    </linearGradient>
    <linearGradient id="ll-paper" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#fff7e2"/>
      <stop offset="0.55" stop-color="#f3dba6"/>
      <stop offset="1" stop-color="#c89b4c"/>
    </linearGradient>
    <linearGradient id="ll-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffd1dc"/>
      <stop offset="0.45" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#9f1239"/>
    </linearGradient>
    <linearGradient id="ll-card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a6370"/>
      <stop offset="1" stop-color="#0b313c"/>
    </linearGradient>
  </defs>

  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#ll-bg)"/>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#ll-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="rgba(246,196,83,0.35)" stroke-width="1.2"/>

  <!-- fanned court cards -->
  <g transform="rotate(-16 30 30)">
    <rect x="12" y="10" width="22" height="30" rx="4" fill="url(#ll-card)" stroke="rgba(94,234,212,0.65)" stroke-width="1.2"/>
    <path d="M23 19 L27.5 23.5 L23 28 L18.5 23.5 Z" fill="#5eead4" opacity="0.85"/>
  </g>
  <g transform="rotate(15 66 28)">
    <rect x="62" y="9" width="22" height="30" rx="4" fill="url(#ll-card)" stroke="rgba(246,196,83,0.65)" stroke-width="1.2"/>
    <circle cx="73" cy="24" r="4.6" fill="none" stroke="#f6c453" stroke-width="1.6"/>
    <circle cx="73" cy="24" r="1.7" fill="#f6c453"/>
  </g>

  <!-- envelope -->
  <rect x="17" y="35" width="62" height="43" rx="7" fill="#04141a" opacity="0.55"/>
  <rect x="16" y="33" width="64" height="44" rx="7" fill="url(#ll-paper)" stroke="url(#ll-gold)" stroke-width="1.8"/>
  <path d="M17 39 L48 59 L79 39" fill="none" stroke="#b9801a" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M19 73 L41 55 M77 73 L55 55" fill="none" stroke="rgba(120,78,16,0.45)" stroke-width="1.4" stroke-linecap="round"/>

  <!-- heart wax seal -->
  <ellipse cx="48" cy="53" rx="15" ry="15" fill="#8a1735" opacity="0.4"/>
  <path d="M48 66 C 34 55, 27 47, 27 40 C 27 33, 32 29, 38 29 C 43 29, 46 32, 48 36 C 50 32, 53 29, 58 29 C 64 29, 69 33, 69 40 C 69 47, 62 55, 48 66 Z" fill="url(#ll-rose)" stroke="#ffe9ad" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M36 39 C 36 35.5, 39 34, 42 35" fill="none" stroke="#fff0f4" stroke-width="1.5" stroke-linecap="round" opacity="0.8"/>

  <!-- sparkles -->
  <path d="M80 17 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#f6c453"/>
  <path d="M14 67 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4"/>
  <circle cx="82" cy="64" r="2" fill="#fb7185" opacity="0.85"/>
</svg>`;

const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="llm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15505d"/>
      <stop offset="0.6" stop-color="#0a2a34"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="llm-paper" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#fff7e2"/>
      <stop offset="1" stop-color="#d4a755"/>
    </linearGradient>
    <linearGradient id="llm-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffd1dc"/>
      <stop offset="0.5" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#9f1239"/>
    </linearGradient>
    <linearGradient id="llm-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff0b8"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#llm-bg)"/>
  <rect x="5" y="5" width="54" height="54" rx="12" fill="none" stroke="rgba(246,196,83,0.4)" stroke-width="1.2"/>
  <rect x="11" y="24" width="42" height="28" rx="5" fill="#04141a" opacity="0.5"/>
  <rect x="10" y="22" width="44" height="29" rx="5" fill="url(#llm-paper)" stroke="#f6c453" stroke-width="1.5"/>
  <path d="M11 26.5 L32 40 L53 26.5" fill="none" stroke="#b9801a" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M12 49 L28 37 M52 49 L36 37" fill="none" stroke="rgba(120,78,16,0.42)" stroke-width="1.1" stroke-linecap="round"/>
  <path d="M32 47 C 23 40, 19 35.5, 19 31.5 C 19 27.5, 22 25, 26 25 C 29 25, 31 27, 32 29.5 C 33 27, 35 25, 38 25 C 42 25, 45 27.5, 45 31.5 C 45 35.5, 41 40, 32 47 Z" fill="url(#llm-rose)" stroke="#ffe9ad" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M50 13 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="url(#llm-gold)"/>
  <circle cx="13" cy="17" r="1.7" fill="#5eead4"/>
</svg>`;

export { art, mini };
export default { art, mini };