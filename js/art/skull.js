// Skull artwork — Lodalite dark/teal/gold palette: a rose coaster and a
// skull coaster resting on a teal table. Inline SVG only, no external assets.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sk-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.55" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="sk-art-glow" cx="50%" cy="42%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.34)"/>
      <stop offset="0.62" stop-color="rgba(94,234,212,.07)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <radialGradient id="sk-art-rose" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ffe6eb"/>
      <stop offset="0.42" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#8c1636"/>
    </radialGradient>
    <radialGradient id="sk-art-bone" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#f7fbfd"/>
      <stop offset="0.52" stop-color="#c7d5dc"/>
      <stop offset="1" stop-color="#5d7480"/>
    </radialGradient>
    <linearGradient id="sk-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9a8"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a6a16"/>
    </linearGradient>
    <radialGradient id="sk-art-teal" cx="36%" cy="30%" r="76%">
      <stop offset="0" stop-color="#1b6670"/>
      <stop offset="0.58" stop-color="#0e3c47"/>
      <stop offset="1" stop-color="#061a22"/>
    </radialGradient>
  </defs>
  <rect x="2" y="2" width="92" height="92" rx="22" fill="url(#sk-art-bg)" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
  <circle cx="48" cy="48" r="40" fill="url(#sk-art-glow)"/>

  <g transform="rotate(-14 37 55)">
    <circle cx="37" cy="55" r="21" fill="url(#sk-art-gold)" stroke="#3c2b0d" stroke-width="1.4"/>
    <circle cx="37" cy="55" r="17.6" fill="url(#sk-art-rose)" stroke="rgba(255,228,233,.7)" stroke-width="1.2"/>
    <path d="M29 53 C29 45 38 42 44 47 C50 52 47 62 39 64 C32 65 27 60 28 54 C30 49 36 48 40 51 C44 55 41 59 37 59 C34 59 33 56 35 54" fill="none" stroke="#7d1230" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M24 65 C29 68 35 70 42 69 C46 68 49 66 51 63" fill="none" stroke="rgba(255,228,233,.55)" stroke-width="1.3" stroke-linecap="round"/>
  </g>

  <g transform="rotate(10 61 40)">
    <circle cx="61" cy="40" r="21" fill="url(#sk-art-gold)" stroke="#3c2b0d" stroke-width="1.4"/>
    <circle cx="61" cy="40" r="17.6" fill="url(#sk-art-teal)" stroke="rgba(94,234,212,.55)" stroke-width="1.2"/>
    <path d="M61 26 C52 26 47 32 47 40 C47 46 50 50 54 52 L54 57 C54 59 56 60 58 60 L64 60 C66 60 68 59 68 57 L68 52 C72 50 75 46 75 40 C75 32 70 26 61 26 Z" fill="url(#sk-art-bone)" stroke="#314652" stroke-width="1.2"/>
    <ellipse cx="55" cy="41" rx="4" ry="4.6" fill="#0a1e27"/>
    <ellipse cx="67" cy="41" rx="4" ry="4.6" fill="#0a1e27"/>
    <path d="M61 45 L58.5 50 L63.5 50 Z" fill="#0a1e27"/>
    <path d="M57 55 L57 59 M61 55 L61 59 M65 55 L65 59" stroke="#314652" stroke-width="1.3" stroke-linecap="round"/>
  </g>

  <circle cx="18" cy="21" r="2" fill="#f6c453" opacity=".8"/>
  <circle cx="79" cy="73" r="1.8" fill="#5eead4" opacity=".75"/>
  <path d="M12 70 C18 78 28 84 38 85" fill="none" stroke="rgba(94,234,212,.28)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sk-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#145b53"/>
      <stop offset="0.58" stop-color="#0b2e38"/>
      <stop offset="1" stop-color="#071a22"/>
    </linearGradient>
    <radialGradient id="sk-mini-glow" cx="50%" cy="44%" r="60%">
      <stop offset="0" stop-color="rgba(94,234,212,.32)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <radialGradient id="sk-mini-rose" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#ffe6eb"/>
      <stop offset="0.45" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#8c1636"/>
    </radialGradient>
    <linearGradient id="sk-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9a8"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#9a6a16"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#sk-mini-bg)" stroke="rgba(246,196,83,.5)" stroke-width="1.4"/>
  <circle cx="32" cy="32" r="27" fill="url(#sk-mini-glow)"/>

  <circle cx="24" cy="37" r="15" fill="url(#sk-mini-gold)" stroke="#3c2b0d" stroke-width="1.1"/>
  <circle cx="24" cy="37" r="12.4" fill="url(#sk-mini-rose)"/>
  <path d="M18 36 C18 30 25 28 29 32 C33 36 30 44 24 45 C19 45 16 41 17 37 C19 33 24 33 27 35 C29 38 27 41 24 41 C22 41 21 39 22 37" fill="none" stroke="#7d1230" stroke-width="1.4" stroke-linecap="round"/>

  <circle cx="42" cy="25" r="15" fill="url(#sk-mini-gold)" stroke="#3c2b0d" stroke-width="1.1"/>
  <circle cx="42" cy="25" r="12.4" fill="#0d3440"/>
  <path d="M42 15 C36 15 32 19 32 24 C32 28 34 31 37 32 L37 36 C37 37.4 38.4 38 40 38 L44 38 C45.6 38 47 37.4 47 36 L47 32 C50 31 52 28 52 24 C52 19 48 15 42 15 Z" fill="#e6f0f4" stroke="#314652" stroke-width="1"/>
  <circle cx="38" cy="25" r="2.7" fill="#0a1e27"/>
  <circle cx="46" cy="25" r="2.7" fill="#0a1e27"/>
  <path d="M42 27.5 L40.4 30.6 L43.6 30.6 Z" fill="#0a1e27"/>
  <path d="M39.5 33.5 L39.5 36 M42 33.5 L42 36 M44.5 33.5 L44.5 36" stroke="#314652" stroke-width="1" stroke-linecap="round"/>
</svg>`;
