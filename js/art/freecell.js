// FreeCell artwork — fanned ivory cards, four teal/gold free-cell slots and
// an ascending foundation motif on the dark Lodalite palette. Inline SVG only,
// no external assets. Gradient ids are prefixed fc-art- / fc-mini-.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="fc-art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12564f"/>
      <stop offset="0.55" stop-color="#0a2c35"/>
      <stop offset="1" stop-color="#061820"/>
    </linearGradient>
    <radialGradient id="fc-art-glow" cx="50%" cy="38%" r="62%">
      <stop offset="0" stop-color="rgba(94,234,212,.36)"/>
      <stop offset="0.62" stop-color="rgba(94,234,212,.06)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="fc-art-ivory" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="0.55" stop-color="#f5ecd5"/>
      <stop offset="1" stop-color="#e2d3ad"/>
    </linearGradient>
    <linearGradient id="fc-art-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.5" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="fc-art-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b5fff5"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="fc-art-red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f87171"/>
      <stop offset="0.5" stop-color="#c62828"/>
      <stop offset="1" stop-color="#7f1d1d"/>
    </linearGradient>
  </defs>

  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#fc-art-bg)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="url(#fc-art-glow)"/>
  <rect x="6" y="6" width="84" height="84" rx="18" fill="none" stroke="url(#fc-art-gold)" stroke-width="1.8" opacity="0.72"/>

  <!-- Four foundation / free-cell slots -->
  <g fill="rgba(6,28,34,0.55)" stroke="url(#fc-art-teal)" stroke-width="1.4">
    <rect x="14" y="14" width="15" height="20" rx="3.2"/>
    <rect x="33" y="14" width="15" height="20" rx="3.2"/>
    <rect x="52" y="14" width="15" height="20" rx="3.2"/>
    <rect x="71" y="14" width="12" height="20" rx="3.2"/>
  </g>
  <g fill="url(#fc-art-teal)" opacity="0.85">
    <circle cx="21.5" cy="24" r="2.1"/>
    <path d="M40.5 20.5l2.8 4.4-2.8 4.4-2.8-4.4z"/>
    <circle cx="59.5" cy="24" r="2.1"/>
  </g>
  <rect x="75" y="22" width="4" height="4" rx="1" fill="url(#fc-art-gold)"/>

  <!-- Fanned tableau cards -->
  <g>
    <rect x="20" y="38" width="27" height="38" rx="4" fill="#7d6e4d" opacity="0.8" transform="rotate(-10 33 57)"/>
    <rect x="19" y="36" width="27" height="38" rx="4" fill="url(#fc-art-ivory)" stroke="#b7a373" stroke-width="1.3" transform="rotate(-10 33 57)"/>
    <rect x="47" y="38" width="27" height="38" rx="4" fill="#7d6e4d" opacity="0.8" transform="rotate(9 60 57)"/>
    <rect x="46" y="36" width="27" height="38" rx="4" fill="url(#fc-art-ivory)" stroke="#b7a373" stroke-width="1.3" transform="rotate(9 60 57)"/>

    <path d="M26 45l3-5 3 5c1.4 2.6-0.4 4.4-3 2.8-2.6 1.6-4.4-0.2-3-2.8z" fill="url(#fc-art-red)" transform="rotate(-10 33 57)"/>
    <text x="23" y="45" font-family="ui-sans-serif,system-ui,sans-serif" font-size="7.5" font-weight="800" fill="#b91c1c" transform="rotate(-10 33 57)">A</text>
    <text x="22.5" y="53" font-family="ui-sans-serif,system-ui,sans-serif" font-size="8" font-weight="800" fill="#b91c1c" transform="rotate(-10 33 57)">&#9829;</text>

    <path d="M52 48c2.8-3.4 6.6-1.4 6.6 1.6 0 2.4-2.8 4.6-6.6 7-3.8-2.4-6.6-4.6-6.6-7 0-3 3.8-5 6.6-1.6z" fill="#172a33" transform="rotate(9 60 57)"/>
    <text x="66" y="46" font-family="ui-sans-serif,system-ui,sans-serif" font-size="7.5" font-weight="800" fill="#172a33" transform="rotate(9 60 57)">K</text>
    <text x="66" y="54" font-family="ui-sans-serif,system-ui,sans-serif" font-size="8" font-weight="800" fill="#172a33" transform="rotate(9 60 57)">&#9824;</text>
  </g>

  <!-- Front center card: Ace of spades with teal/gold frame -->
  <g>
    <rect x="34" y="48" width="28" height="37" rx="4.5" fill="#071a20" opacity="0.6"/>
    <rect x="33" y="45" width="29" height="39" rx="4.5" fill="url(#fc-art-ivory)" stroke="url(#fc-art-gold)" stroke-width="1.8"/>
    <rect x="37" y="49" width="21" height="31" rx="2.6" fill="none" stroke="#b7a373" stroke-width="1" opacity="0.7"/>
    <text x="40" y="56" font-family="ui-sans-serif,system-ui,sans-serif" font-size="9" font-weight="800" fill="#12212b">A</text>
    <text x="39.5" y="65" font-family="ui-sans-serif,system-ui,sans-serif" font-size="9" font-weight="800" fill="#12212b">&#9824;</text>
    <path d="M47.5 62c-4.2 3-6.2 5.4-6.2 8.4 0 2.5 2.5 4.4 6.2 4.4s6.2-1.9 6.2-4.4c0-3-2-5.4-6.2-8.4z" fill="url(#fc-art-teal)" opacity="0.22"/>
  </g>

  <!-- Sparkle + gold trail -->
  <g fill="url(#fc-art-gold)">
    <path d="M72 49l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/>
    <circle cx="80" cy="64" r="1.4" opacity="0.8"/>
    <circle cx="15" cy="68" r="1.2" opacity="0.7"/>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="fc-mini-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12564f"/>
      <stop offset="0.6" stop-color="#0a2c35"/>
      <stop offset="1" stop-color="#061820"/>
    </linearGradient>
    <radialGradient id="fc-mini-glow" cx="50%" cy="42%" r="58%">
      <stop offset="0" stop-color="rgba(94,234,212,.38)"/>
      <stop offset="1" stop-color="rgba(94,234,212,0)"/>
    </radialGradient>
    <linearGradient id="fc-mini-ivory" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="0.55" stop-color="#f5ecd5"/>
      <stop offset="1" stop-color="#e2d3ad"/>
    </linearGradient>
    <linearGradient id="fc-mini-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe7a3"/>
      <stop offset="0.55" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#b8862a"/>
    </linearGradient>
    <linearGradient id="fc-mini-teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b5fff5"/>
      <stop offset="0.55" stop-color="#5eead4"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>

  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#fc-mini-bg)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#fc-mini-glow)"/>
  <rect x="4" y="4" width="56" height="56" rx="13" fill="none" stroke="url(#fc-mini-gold)" stroke-width="1.5" opacity="0.75"/>

  <!-- Top row: two teal free-cell slots + gold foundation slot -->
  <rect x="11" y="11" width="11" height="15" rx="2.6" fill="rgba(6,28,34,0.6)" stroke="url(#fc-mini-teal)" stroke-width="1.2"/>
  <rect x="25" y="11" width="11" height="15" rx="2.6" fill="rgba(6,28,34,0.6)" stroke="url(#fc-mini-teal)" stroke-width="1.2"/>
  <rect x="40" y="11" width="13" height="15" rx="2.6" fill="rgba(6,28,34,0.6)" stroke="url(#fc-mini-gold)" stroke-width="1.2"/>
  <path d="M46.5 15l3 4.2-3 4.2-3-4.2z" fill="url(#fc-mini-gold)"/>
  <circle cx="16.5" cy="18.5" r="1.8" fill="url(#fc-mini-teal)"/>
  <circle cx="30.5" cy="18.5" r="1.8" fill="url(#fc-mini-teal)"/>

  <!-- Fan of three cards -->
  <rect x="15" y="33" width="18" height="25" rx="3.4" fill="#7d6e4d" opacity="0.8" transform="rotate(-11 24 45)"/>
  <rect x="14" y="31" width="18" height="25" rx="3.4" fill="url(#fc-mini-ivory)" stroke="#b7a373" stroke-width="1.1" transform="rotate(-11 24 45)"/>
  <text x="18" y="39" font-family="ui-sans-serif,system-ui,sans-serif" font-size="6.5" font-weight="800" fill="#b91c1c" transform="rotate(-11 24 45)">A&#9829;</text>

  <rect x="34" y="33" width="18" height="25" rx="3.4" fill="#7d6e4d" opacity="0.8" transform="rotate(11 43 45)"/>
  <rect x="33" y="31" width="18" height="25" rx="3.4" fill="url(#fc-mini-ivory)" stroke="#b7a373" stroke-width="1.1" transform="rotate(11 43 45)"/>
  <text x="45" y="39" font-family="ui-sans-serif,system-ui,sans-serif" font-size="6.5" font-weight="800" fill="#12212b" transform="rotate(11 43 45)">K&#9824;</text>

  <rect x="24" y="36" width="19" height="25" rx="3.6" fill="#061820" opacity="0.55"/>
  <rect x="23" y="34" width="19" height="25" rx="3.6" fill="url(#fc-mini-ivory)" stroke="url(#fc-mini-gold)" stroke-width="1.6"/>
  <text x="27" y="42" font-family="ui-sans-serif,system-ui,sans-serif" font-size="7" font-weight="800" fill="#12212b">A&#9824;</text>
  <path d="M32.5 44c-2.6 1.9-3.8 3.3-3.8 5.1 0 1.5 1.5 2.7 3.8 2.7s3.8-1.2 3.8-2.7c0-1.8-1.2-3.2-3.8-5.1z" fill="#12212b" opacity="0.82"/>

  <!-- Sparkle -->
  <path d="M53 41l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="url(#fc-mini-gold)"/>
  <circle cx="10" cy="52" r="1.2" fill="url(#fc-mini-teal)" opacity="0.85"/>
</svg>`;

export default { art, mini };
