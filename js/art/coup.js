// Coup artwork — inline SVG in the Lodalite dark/teal/gold gem palette.
// Theme: a gold masquerade mask over fanned influence cards, with a slender
// dagger and a teal gem — intrigue, bluffing and hidden roles.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ca-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.55" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="ca-glow" cx="50%" cy="46%" r="60%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ca-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.52" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b9801a"/>
    </linearGradient>
    <linearGradient id="ca-card" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#175766"/>
      <stop offset="0.55" stop-color="#0d3a46"/>
      <stop offset="1" stop-color="#082630"/>
    </linearGradient>
    <linearGradient id="ca-steel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f2fdff"/>
      <stop offset="0.5" stop-color="#8fdfe6"/>
      <stop offset="1" stop-color="#2a7d8a"/>
    </linearGradient>
    <linearGradient id="ca-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6c453"/>
      <stop offset="0.5" stop-color="#f7d774"/>
      <stop offset="1" stop-color="#8a5a12"/>
    </linearGradient>
    <filter id="ca-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#020b0f" flood-opacity="0.65"/>
    </filter>
    <filter id="ca-soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="1.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="ca-clip"><rect x="5" y="5" width="86" height="86" rx="19"/></clipPath>
  </defs>

  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#ca-bg)"/>
  <g clip-path="url(#ca-clip)">
    <rect x="5" y="5" width="86" height="86" fill="url(#ca-glow)"/>

    <!-- Fanned influence cards -->
    <g filter="url(#ca-shadow)">
      <g transform="rotate(-18 30 52)">
        <rect x="16" y="28" width="27" height="42" rx="4.5" fill="url(#ca-card)" stroke="rgba(246,196,83,.7)" stroke-width="1.1"/>
        <rect x="17.6" y="29.6" width="23.8" height="38.8" rx="3.4" fill="none" stroke="rgba(94,234,212,.22)" stroke-width="0.5"/>
        <path d="M21.5 48 l4.2 -8 4.3 6 3 -4.6 2.8 5.4 -3.2 4.4 -4.2 -1.6 -4.1 2z" fill="none" stroke="#f6c453" stroke-width="1.3" stroke-linejoin="round"/>
      </g>
      <g transform="rotate(17 66 52)">
        <rect x="53" y="28" width="27" height="42" rx="4.5" fill="url(#ca-card)" stroke="rgba(246,196,83,.7)" stroke-width="1.1"/>
        <rect x="54.6" y="29.6" width="23.8" height="38.8" rx="3.4" fill="none" stroke="rgba(94,234,212,.22)" stroke-width="0.5"/>
        <path d="M66.5 58.5 C60.5 53.5 60 49 62.8 46.6 C64.6 45.1 66.5 46.4 66.5 48 C66.5 46.4 68.4 45.1 70.2 46.6 C73 49 72.5 53.5 66.5 58.5 Z" fill="none" stroke="#f0abfc" stroke-width="1.3" stroke-linejoin="round"/>
      </g>
    </g>

    <!-- Dagger behind the mask -->
    <g transform="rotate(-34 48 48)" filter="url(#ca-shadow)">
      <path d="M44.7 20 L51.3 20 L50 55 L48 63 L46 55 Z" fill="url(#ca-steel)" stroke="rgba(210,248,250,.75)" stroke-width="0.7" stroke-linejoin="round"/>
      <path d="M41 58.5 L55 58.5 L55 61 L41 61 Z" fill="url(#ca-gold)" stroke="rgba(255,244,204,.6)" stroke-width="0.5"/>
      <rect x="46.6" y="61" width="2.8" height="0.9" fill="none"/>
      <path d="M45.4 61 L50.6 61 L50.2 70 L48 73 L45.8 70 Z" fill="#5b3a12" stroke="rgba(246,196,83,.6)" stroke-width="0.6" stroke-linejoin="round"/>
      <circle cx="48" cy="68" r="1.3" fill="url(#ca-gold)"/>
    </g>

    <!-- Masquerade mask -->
    <g filter="url(#ca-soft)">
      <path d="M22 44 C25 33 38 31 45 38 C46 39 50 39 51 38 C58 31 71 33 74 44 C76 52 69 60 61 58 C55 56.5 52 50 48 50 C44 50 41 56.5 35 58 C27 60 20 52 22 44 Z" fill="url(#ca-rose)" stroke="rgba(255,244,204,.85)" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M27 44 C30 38 37 37 42 41 C38 43 33 45 28 48 Z" fill="#0a2029" opacity="0.92"/>
      <path d="M69 44 C66 38 59 37 54 41 C58 43 63 45 68 48 Z" fill="#0a2029" opacity="0.92"/>
      <path d="M45 37.6 C46 35.4 47 34.4 48 33 C49 34.4 50 35.4 51 37.6 Z" fill="#5eead4" opacity="0.9"/>
      <path d="M31 50 C34 55 39 55.3 42 52" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="0.9" stroke-linecap="round"/>
      <path d="M65 50 C62 55 57 55.3 54 52" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="0.9" stroke-linecap="round"/>
      <circle cx="35" cy="45" r="1.1" fill="#5eead4"/>
      <circle cx="61" cy="45" r="1.1" fill="#5eead4"/>
    </g>

    <!-- Gold gem and sparkles -->
    <g transform="rotate(45 81 15)" filter="url(#ca-soft)">
      <rect x="75.5" y="9.5" width="11" height="11" rx="2.6" fill="url(#ca-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.8"/>
      <rect x="78" y="12" width="4.2" height="4.2" rx="1.2" fill="rgba(255,255,255,.35)"/>
    </g>
    <path d="M13.5 18 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#5eead4" opacity="0.92"/>
    <path d="M84 76 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#f6c453" opacity="0.9"/>
    <circle cx="16" cy="74" r="1.1" fill="#f6c453" opacity="0.7"/>
  </g>
  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="cm-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.52" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b9801a"/>
    </linearGradient>
    <linearGradient id="cm-steel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f2fdff"/>
      <stop offset="0.5" stop-color="#8fdfe6"/>
      <stop offset="1" stop-color="#2a7d8a"/>
    </linearGradient>
    <filter id="cm-soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="0.8" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#cm-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.1"/>

  <!-- Dagger -->
  <g transform="rotate(-32 32 32)">
    <path d="M29.7 10 L34.3 10 L33.2 36 L32 42 L30.8 36 Z" fill="url(#cm-steel)" stroke="rgba(210,248,250,.7)" stroke-width="0.6" stroke-linejoin="round"/>
    <path d="M26.6 39 L37.4 39 L37.4 41 L26.6 41 Z" fill="url(#cm-gold)"/>
    <path d="M30.2 41 L33.8 41 L33.5 48 L32 50 L30.5 48 Z" fill="#5b3a12" stroke="rgba(246,196,83,.6)" stroke-width="0.5" stroke-linejoin="round"/>
  </g>

  <!-- Mask -->
  <g filter="url(#cm-soft)">
    <path d="M13 31 C15 23 25 22 30 27 C30.8 27.8 33.2 27.8 34 27 C39 22 49 23 51 31 C52.5 37 47 42 41.5 40.6 C37.3 39.5 34.8 35 32 35 C29.2 35 26.7 39.5 22.5 40.6 C17 42 11.5 37 13 31 Z" fill="url(#cm-gold)" stroke="rgba(255,244,204,.85)" stroke-width="1" stroke-linejoin="round"/>
    <path d="M17 31 C19.4 26.6 24.6 26 28.2 28.8 C25.2 30.4 21.4 31.8 17.8 34 Z" fill="#0a2029" opacity="0.92"/>
    <path d="M47 31 C44.6 26.6 39.4 26 35.8 28.8 C38.8 30.4 42.6 31.8 46.2 34 Z" fill="#0a2029" opacity="0.92"/>
    <circle cx="22" cy="31.6" r="0.9" fill="#5eead4"/>
    <circle cx="42" cy="31.6" r="0.9" fill="#5eead4"/>
    <path d="M30 26.5 L32 23.8 L34 26.5 Z" fill="#5eead4" opacity="0.9"/>
  </g>

  <!-- Gem -->
  <g transform="rotate(45 52 12)" filter="url(#cm-soft)">
    <rect x="48" y="8" width="8" height="8" rx="2" fill="url(#cm-gold)" stroke="rgba(255,244,204,.85)" stroke-width="0.6"/>
  </g>
  <path d="M11 49 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#5eead4" opacity="0.9"/>
</svg>`;

export default { art, mini };
