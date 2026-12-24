// Nine Men's Morris artwork — inline SVG tiles for the lobby/home shell.
// Palette matches Lodalite's dark navy / teal / gold gem theme.

const NMM_STONES = `
  <defs>
    <radialGradient id="nmm-gold" cx="35%" cy="28%" r="75%">
      <stop offset="0%" stop-color="#fff4c9"/>
      <stop offset="42%" stop-color="#f6c453"/>
      <stop offset="78%" stop-color="#c0801c"/>
      <stop offset="100%" stop-color="#6f420b"/>
    </radialGradient>
    <radialGradient id="nmm-teal" cx="35%" cy="28%" r="75%">
      <stop offset="0%" stop-color="#dbfffa"/>
      <stop offset="42%" stop-color="#5eead4"/>
      <stop offset="78%" stop-color="#1c9c90"/>
      <stop offset="100%" stop-color="#0a4d4b"/>
    </radialGradient>
  </defs>`;

export const art = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    ${NMM_STONES}
    <defs>
      <linearGradient id="nmm-art-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1b2c55"/>
        <stop offset="58%" stop-color="#0e1934"/>
        <stop offset="100%" stop-color="#17234a"/>
      </linearGradient>
      <radialGradient id="nmm-art-glow" cx="30%" cy="18%" r="70%">
        <stop offset="0%" stop-color="#5eead4" stop-opacity=".22"/>
        <stop offset="100%" stop-color="#5eead4" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="4" y="4" width="88" height="88" rx="16" fill="url(#nmm-art-bg)"/>
    <rect x="4" y="4" width="88" height="88" rx="16" fill="url(#nmm-art-glow)"/>
    <rect x="4.8" y="4.8" width="86.4" height="86.4" rx="15.4" fill="none" stroke="rgba(166,190,255,.28)" stroke-width="1.4"/>

    <g fill="none" stroke="#f2e2bd" stroke-opacity=".58" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      <rect x="14" y="14" width="68" height="68" rx="2.5"/>
      <rect x="26" y="26" width="44" height="44" rx="2"/>
      <rect x="38" y="38" width="20" height="20" rx="1.5"/>
      <path d="M48 14v12M48 70v12M14 48h12M70 48h12"/>
      <path d="M48 26v12M48 58v12M26 48h12M58 48h12"/>
    </g>

    <path d="M14 14H82" fill="none" stroke="#f6c453" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round"/>

    <g fill="#f3e2b8" fill-opacity=".85">
      <circle cx="14" cy="14" r="2.2"/><circle cx="48" cy="14" r="2.2"/><circle cx="82" cy="14" r="2.2"/>
      <circle cx="26" cy="26" r="2"/><circle cx="48" cy="26" r="2"/><circle cx="70" cy="26" r="2"/>
      <circle cx="38" cy="38" r="1.8"/><circle cx="48" cy="38" r="1.8"/><circle cx="58" cy="38" r="1.8"/>
      <circle cx="14" cy="48" r="2.2"/><circle cx="26" cy="48" r="2"/><circle cx="38" cy="48" r="1.8"/>
      <circle cx="58" cy="48" r="1.8"/><circle cx="70" cy="48" r="2"/><circle cx="82" cy="48" r="2.2"/>
      <circle cx="38" cy="58" r="1.8"/><circle cx="48" cy="58" r="1.8"/><circle cx="58" cy="58" r="1.8"/>
      <circle cx="26" cy="70" r="2"/><circle cx="48" cy="70" r="2"/><circle cx="70" cy="70" r="2"/>
      <circle cx="14" cy="82" r="2.2"/><circle cx="48" cy="82" r="2.2"/><circle cx="82" cy="82" r="2.2"/>
    </g>

    <g>
      <circle cx="14" cy="14" r="6" fill="#4a2c08" opacity=".55"/>
      <circle cx="14" cy="14" r="5.4" fill="url(#nmm-gold)" stroke="rgba(77,42,4,.75)" stroke-width=".8"/>
      <circle cx="48" cy="14" r="6" fill="#4a2c08" opacity=".55"/>
      <circle cx="48" cy="14" r="5.4" fill="url(#nmm-gold)" stroke="rgba(77,42,4,.75)" stroke-width=".8"/>
      <circle cx="82" cy="14" r="6" fill="#4a2c08" opacity=".55"/>
      <circle cx="82" cy="14" r="5.4" fill="url(#nmm-gold)" stroke="rgba(77,42,4,.75)" stroke-width=".8"/>

      <circle cx="26" cy="48" r="5.6" fill="#032b2a" opacity=".55"/>
      <circle cx="26" cy="48" r="5" fill="url(#nmm-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".8"/>
      <circle cx="70" cy="48" r="5.6" fill="#032b2a" opacity=".55"/>
      <circle cx="70" cy="48" r="5" fill="url(#nmm-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".8"/>
      <circle cx="48" cy="70" r="5.6" fill="#032b2a" opacity=".55"/>
      <circle cx="48" cy="70" r="5" fill="url(#nmm-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".8"/>
      <circle cx="82" cy="82" r="5.6" fill="#032b2a" opacity=".55"/>
      <circle cx="82" cy="82" r="5" fill="url(#nmm-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".8"/>
      <circle cx="38" cy="38" r="4.7" fill="#4a2c08" opacity=".5"/>
      <circle cx="38" cy="38" r="4.2" fill="url(#nmm-gold)" stroke="rgba(77,42,4,.75)" stroke-width=".7"/>
    </g>
  </svg>`;

export const mini = `
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="nmm-mini-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1a2a52"/>
        <stop offset="100%" stop-color="#0b132b"/>
      </linearGradient>
      <radialGradient id="nmm-mini-gold" cx="35%" cy="28%" r="75%">
        <stop offset="0%" stop-color="#fff4c9"/>
        <stop offset="50%" stop-color="#f6c453"/>
        <stop offset="100%" stop-color="#8f5a12"/>
      </radialGradient>
      <radialGradient id="nmm-mini-teal" cx="35%" cy="28%" r="75%">
        <stop offset="0%" stop-color="#dbfffa"/>
        <stop offset="50%" stop-color="#5eead4"/>
        <stop offset="100%" stop-color="#0f5f5c"/>
      </radialGradient>
    </defs>
    <rect width="64" height="64" rx="9" fill="url(#nmm-mini-bg)"/>
    <rect x="1" y="1" width="62" height="62" rx="8.4" fill="none" stroke="rgba(166,190,255,.25)" stroke-width="1"/>

    <g fill="none" stroke="#f2e2bd" stroke-opacity=".62" stroke-width="1.9" stroke-linecap="round">
      <rect x="10" y="10" width="44" height="44" rx="2"/>
      <rect x="18" y="18" width="28" height="28" rx="1.6"/>
      <rect x="26" y="26" width="12" height="12" rx="1.2"/>
      <path d="M32 10v8M32 46v8M10 32h8M46 32h8"/>
      <path d="M32 18v8M32 38v8M18 32h8M38 32h8"/>
    </g>
    <path d="M10 10H54" fill="none" stroke="#f6c453" stroke-opacity=".75" stroke-width="2.1" stroke-linecap="round"/>

    <g fill="#f6c453">
      <circle cx="10" cy="10" r="4.1" fill="url(#nmm-mini-gold)" stroke="rgba(70,38,4,.75)" stroke-width=".6"/>
      <circle cx="32" cy="10" r="4.1" fill="url(#nmm-mini-gold)" stroke="rgba(70,38,4,.75)" stroke-width=".6"/>
      <circle cx="54" cy="10" r="4.1" fill="url(#nmm-mini-gold)" stroke="rgba(70,38,4,.75)" stroke-width=".6"/>
      <circle cx="18" cy="32" r="3.9" fill="url(#nmm-mini-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".6"/>
      <circle cx="46" cy="32" r="3.9" fill="url(#nmm-mini-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".6"/>
      <circle cx="32" cy="46" r="3.9" fill="url(#nmm-mini-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".6"/>
      <circle cx="54" cy="54" r="3.9" fill="url(#nmm-mini-teal)" stroke="rgba(4,52,49,.8)" stroke-width=".6"/>
      <circle cx="26" cy="26" r="3.3" fill="url(#nmm-mini-gold)" stroke="rgba(70,38,4,.75)" stroke-width=".5"/>
    </g>
  </svg>`;

export default { art, mini };
