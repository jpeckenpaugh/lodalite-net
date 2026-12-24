// Ludo artwork — inline SVG, Lodalite dark/teal/gold gem palette.
// Theme: a glowing four-colour Ludo cross board (four corner yards, track and
// central home gem) with a plump dice showing five pips in the centre.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lu-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="0.55" stop-color="#0b2b35"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <radialGradient id="lu-glow" cx="50%" cy="50%" r="52%">
      <stop offset="0" stop-color="#1f7a70" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#061419" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lu-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="lu-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b6fff2"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#168078"/>
    </linearGradient>
    <linearGradient id="lu-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffc2cb"/>
      <stop offset="0.55" stop-color="#fb7185"/>
      <stop offset="1" stop-color="#8f2436"/>
    </linearGradient>
    <linearGradient id="lu-violet" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ddd0ff"/>
      <stop offset="0.55" stop-color="#a78bfa"/>
      <stop offset="1" stop-color="#4b3a91"/>
    </linearGradient>
    <linearGradient id="lu-track" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f2fbf8"/>
      <stop offset="1" stop-color="#c3ddd7"/>
    </linearGradient>
    <filter id="lu-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="1.6" stdDeviation="2" flood-color="#020b0f" flood-opacity="0.7"/>
    </filter>
    <filter id="lu-soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="1.3" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#lu-bg)"/>
  <rect x="5" y="5" width="86" height="86" rx="19" fill="url(#lu-glow)"/>

  <!-- Cross track -->
  <g filter="url(#lu-shadow)">
    <rect x="17" y="37" width="62" height="22" rx="4" fill="url(#lu-track)" stroke="rgba(246,196,83,.55)" stroke-width="1"/>
    <rect x="37" y="17" width="22" height="62" rx="4" fill="url(#lu-track)" stroke="rgba(246,196,83,.55)" stroke-width="1"/>
  </g>

  <!-- Track lane tiles -->
  <g fill="rgba(10,40,48,.18)">
    <rect x="23" y="41" width="7" height="6" rx="1.4"/>
    <rect x="23" y="49" width="7" height="6" rx="1.4"/>
    <rect x="66" y="41" width="7" height="6" rx="1.4"/>
    <rect x="66" y="49" width="7" height="6" rx="1.4"/>
    <rect x="41" y="23" width="6" height="7" rx="1.4"/>
    <rect x="49" y="23" width="6" height="7" rx="1.4"/>
    <rect x="41" y="66" width="6" height="7" rx="1.4"/>
    <rect x="49" y="66" width="6" height="7" rx="1.4"/>
  </g>

  <!-- Home columns toward the centre -->
  <rect x="45" y="20" width="6" height="16" rx="2" fill="url(#lu-rose)"/>
  <rect x="45" y="60" width="6" height="16" rx="2" fill="url(#lu-gold)"/>
  <rect x="20" y="45" width="16" height="6" rx="2" fill="url(#lu-teal)"/>
  <rect x="60" y="45" width="16" height="6" rx="2" fill="url(#lu-violet)"/>

  <!-- Four corner yards -->
  <g filter="url(#lu-shadow)">
    <rect x="10" y="10" width="21" height="21" rx="6" fill="url(#lu-teal)" stroke="rgba(255,255,255,.55)" stroke-width="0.9"/>
    <rect x="65" y="10" width="21" height="21" rx="6" fill="url(#lu-rose)" stroke="rgba(255,255,255,.55)" stroke-width="0.9"/>
    <rect x="10" y="65" width="21" height="21" rx="6" fill="url(#lu-gold)" stroke="rgba(255,255,255,.55)" stroke-width="0.9"/>
    <rect x="65" y="65" width="21" height="21" rx="6" fill="url(#lu-violet)" stroke="rgba(255,255,255,.55)" stroke-width="0.9"/>
  </g>
  <g fill="rgba(6,20,25,.35)">
    <circle cx="16.5" cy="16.5" r="3"/>
    <circle cx="24.5" cy="24.5" r="3"/>
    <circle cx="71.5" cy="16.5" r="3"/>
    <circle cx="79.5" cy="24.5" r="3"/>
    <circle cx="16.5" cy="71.5" r="3"/>
    <circle cx="24.5" cy="79.5" r="3"/>
    <circle cx="71.5" cy="71.5" r="3"/>
    <circle cx="79.5" cy="79.5" r="3"/>
  </g>
  <g fill="#fff6dd">
    <circle cx="16.5" cy="16.5" r="1.5"/>
    <circle cx="24.5" cy="24.5" r="1.5"/>
    <circle cx="71.5" cy="16.5" r="1.5"/>
    <circle cx="79.5" cy="24.5" r="1.5"/>
    <circle cx="16.5" cy="71.5" r="1.5"/>
    <circle cx="24.5" cy="79.5" r="1.5"/>
    <circle cx="71.5" cy="71.5" r="1.5"/>
    <circle cx="79.5" cy="79.5" r="1.5"/>
  </g>

  <!-- Centre home gem with dice -->
  <g filter="url(#lu-soft)">
    <rect x="40" y="40" width="16" height="16" rx="3.5" transform="rotate(45 48 48)" fill="url(#lu-gold)" stroke="rgba(255,247,220,.9)" stroke-width="0.9"/>
  </g>
  <g transform="rotate(-9 48 48)" filter="url(#lu-shadow)">
    <rect x="38" y="38" width="20" height="20" rx="4.4" fill="#fdfbf3" stroke="rgba(246,196,83,.85)" stroke-width="1.2"/>
    <circle cx="43" cy="43" r="1.7" fill="#12343d"/>
    <circle cx="53" cy="43" r="1.7" fill="#12343d"/>
    <circle cx="48" cy="48" r="1.7" fill="#c48f1c"/>
    <circle cx="43" cy="53" r="1.7" fill="#12343d"/>
    <circle cx="53" cy="53" r="1.7" fill="#12343d"/>
  </g>

  <!-- Sparkles -->
  <path d="M82 36 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1z" fill="#f6c453" opacity="0.92"/>
  <path d="M13 38 l0.8 1.9 1.9 0.8 -1.9 0.8 -0.8 1.9 -0.8 -1.9 -1.9 -0.8 1.9 -0.8z" fill="#5eead4" opacity="0.88"/>

  <rect x="5.5" y="5.5" width="85" height="85" rx="18.5" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.6"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14505c"/>
      <stop offset="1" stop-color="#061419"/>
    </linearGradient>
    <linearGradient id="lm-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9ad"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#c48f1c"/>
    </linearGradient>
    <linearGradient id="lm-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b6fff2"/>
      <stop offset="1" stop-color="#168078"/>
    </linearGradient>
    <linearGradient id="lm-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffc2cb"/>
      <stop offset="1" stop-color="#8f2436"/>
    </linearGradient>
    <linearGradient id="lm-violet" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ddd0ff"/>
      <stop offset="1" stop-color="#4b3a91"/>
    </linearGradient>
    <filter id="lm-shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#020b0f" flood-opacity="0.65"/>
    </filter>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#lm-bg)"/>
  <rect x="4.5" y="4.5" width="55" height="55" rx="13.5" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1.1"/>

  <!-- Cross track -->
  <g filter="url(#lm-shadow)">
    <rect x="12" y="25" width="40" height="14" rx="3" fill="#eef8f5" stroke="rgba(246,196,83,.55)" stroke-width="0.8"/>
    <rect x="25" y="12" width="14" height="40" rx="3" fill="#eef8f5" stroke="rgba(246,196,83,.55)" stroke-width="0.8"/>
  </g>

  <!-- Home columns -->
  <rect x="30" y="14" width="4" height="10" rx="1.4" fill="url(#lm-rose)"/>
  <rect x="30" y="40" width="4" height="10" rx="1.4" fill="url(#lm-gold)"/>
  <rect x="14" y="30" width="10" height="4" rx="1.4" fill="url(#lm-teal)"/>
  <rect x="40" y="30" width="10" height="4" rx="1.4" fill="url(#lm-violet)"/>

  <!-- Corner yards -->
  <g filter="url(#lm-shadow)">
    <rect x="7" y="7" width="14" height="14" rx="4" fill="url(#lm-teal)" stroke="rgba(255,255,255,.55)" stroke-width="0.7"/>
    <rect x="43" y="7" width="14" height="14" rx="4" fill="url(#lm-rose)" stroke="rgba(255,255,255,.55)" stroke-width="0.7"/>
    <rect x="7" y="43" width="14" height="14" rx="4" fill="url(#lm-gold)" stroke="rgba(255,255,255,.55)" stroke-width="0.7"/>
    <rect x="43" y="43" width="14" height="14" rx="4" fill="url(#lm-violet)" stroke="rgba(255,255,255,.55)" stroke-width="0.7"/>
  </g>
  <g fill="#fff6dd">
    <circle cx="11.5" cy="11.5" r="1.5"/>
    <circle cx="16.5" cy="16.5" r="1.5"/>
    <circle cx="47.5" cy="11.5" r="1.5"/>
    <circle cx="52.5" cy="16.5" r="1.5"/>
    <circle cx="11.5" cy="47.5" r="1.5"/>
    <circle cx="16.5" cy="52.5" r="1.5"/>
    <circle cx="47.5" cy="47.5" r="1.5"/>
    <circle cx="52.5" cy="52.5" r="1.5"/>
  </g>

  <!-- Central die -->
  <g transform="rotate(-8 32 32)" filter="url(#lm-shadow)">
    <rect x="25" y="25" width="14" height="14" rx="3.4" fill="#fdfbf3" stroke="rgba(246,196,83,.9)" stroke-width="1"/>
    <circle cx="29" cy="29" r="1.25" fill="#12343d"/>
    <circle cx="35" cy="29" r="1.25" fill="#12343d"/>
    <circle cx="32" cy="32" r="1.25" fill="#c48f1c"/>
    <circle cx="29" cy="35" r="1.25" fill="#12343d"/>
    <circle cx="35" cy="35" r="1.25" fill="#12343d"/>
  </g>
</svg>`;
