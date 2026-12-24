// Crazy Eights artwork — inline SVG strings, no external assets.
// Dark teal table, fanned playing cards and a glowing wild 8 with four suits.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Crazy Eights">
  <defs>
    <linearGradient id="c8Bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123543"/>
      <stop offset="0.55" stop-color="#0a222d"/>
      <stop offset="1" stop-color="#06151c"/>
    </linearGradient>
    <linearGradient id="c8Teal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#9af7e7"/>
      <stop offset="1" stop-color="#2dd4bf"/>
    </linearGradient>
    <linearGradient id="c8Gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a3"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
    <linearGradient id="c8Card" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e7dfcb"/>
    </linearGradient>
    <radialGradient id="c8Glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#c8Bg)"/>
  <rect x="4.5" y="4.5" width="87" height="87" rx="19.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <circle cx="48" cy="50" r="36" fill="url(#c8Glow)"/>
  <g opacity="0.55" stroke-linecap="round">
    <path d="M48 13 L48 6" stroke="#f6c453" stroke-width="2"/>
    <path d="M25 22 L20 17" stroke="#5eead4" stroke-width="2"/>
    <path d="M71 22 L76 17" stroke="#5eead4" stroke-width="2"/>
    <path d="M18 50 L11 50" stroke="#f6c453" stroke-width="2"/>
    <path d="M78 50 L85 50" stroke="#f6c453" stroke-width="2"/>
    <path d="M25 76 L20 81" stroke="#5eead4" stroke-width="2"/>
    <path d="M71 76 L76 81" stroke="#5eead4" stroke-width="2"/>
  </g>
  <!-- Left card -->
  <g transform="rotate(-18 30 55)">
    <rect x="15" y="32" width="27" height="38" rx="4.5" fill="url(#c8Card)" stroke="#0a222d" stroke-opacity="0.45"/>
    <text x="20" y="42" font-family="system-ui, sans-serif" font-size="10" font-weight="800" fill="#c82f45">7</text>
    <text x="23.5" y="54" font-family="system-ui, sans-serif" font-size="14" text-anchor="middle" fill="#c82f45">♦</text>
  </g>
  <!-- Right card -->
  <g transform="rotate(18 66 55)">
    <rect x="54" y="32" width="27" height="38" rx="4.5" fill="url(#c8Card)" stroke="#0a222d" stroke-opacity="0.45"/>
    <text x="59" y="42" font-family="system-ui, sans-serif" font-size="10" font-weight="800" fill="#16283a">Q</text>
    <text x="67.5" y="54" font-family="system-ui, sans-serif" font-size="14" text-anchor="middle" fill="#16283a">♣</text>
    <circle cx="66" cy="60" r="2.2" fill="#2dd4bf"/>
  </g>
  <!-- Center wild 8 -->
  <g>
    <rect x="33" y="24" width="31" height="44" rx="5" fill="url(#c8Card)" stroke="#0a222d" stroke-opacity="0.5"/>
    <rect x="34.5" y="25.5" width="28" height="41" rx="4" fill="none" stroke="#5eead4" stroke-opacity="0.5"/>
    <text x="38" y="34" font-family="system-ui, sans-serif" font-size="9" font-weight="800" fill="#0f7c74">8</text>
    <text x="38" y="64" font-family="system-ui, sans-serif" font-size="9" font-weight="800" fill="#c82f45" transform="rotate(180 41.5 60.5)">8</text>
    <text x="48.5" y="53" font-family="system-ui, sans-serif" font-size="26" font-weight="900" text-anchor="middle" fill="#0f7c74">8</text>
    <rect x="39" y="59" width="19" height="5.5" rx="2.75" fill="url(#c8Gold)"/>
    <text x="48.5" y="63" font-family="system-ui, sans-serif" font-size="4.2" font-weight="800" text-anchor="middle" fill="#3a2600">WILD</text>
    <circle cx="42" cy="43" r="2" fill="#2dd4bf"/>
    <circle cx="55" cy="43" r="2" fill="#f6c453"/>
  </g>
  <g font-family="system-ui, sans-serif" font-size="8.5" font-weight="800" text-anchor="middle">
    <circle cx="24" cy="80" r="6" fill="#0b232c" stroke="#5eead4" stroke-opacity="0.6"/>
    <text x="24" y="83" fill="#7ff2e1">♣</text>
    <circle cx="48" cy="80" r="6" fill="#0b232c" stroke="#f6c453" stroke-opacity="0.65"/>
    <text x="48" y="83" fill="#f6c453">♥</text>
    <circle cx="72" cy="80" r="6" fill="#0b232c" stroke="#5eead4" stroke-opacity="0.6"/>
    <text x="72" y="83" fill="#7ff2e1">♠</text>
  </g>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Crazy Eights">
  <defs>
    <linearGradient id="c8MiniBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#123543"/>
      <stop offset="1" stop-color="#06151c"/>
    </linearGradient>
    <linearGradient id="c8MiniCard" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#fffdf5"/>
      <stop offset="1" stop-color="#e6ddc8"/>
    </linearGradient>
    <linearGradient id="c8MiniGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a3"/>
      <stop offset="1" stop-color="#f6c453"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#c8MiniBg)"/>
  <rect x="3.5" y="3.5" width="57" height="57" rx="13.5" fill="none" stroke="#5eead4" stroke-opacity="0.3"/>
  <g transform="rotate(-16 26 34)">
    <rect x="16" y="20" width="20" height="28" rx="4" fill="url(#c8MiniCard)" stroke="#0a222d" stroke-opacity="0.4"/>
    <text x="20" y="29" font-family="system-ui, sans-serif" font-size="8" font-weight="800" fill="#c82f45">7</text>
    <text x="26" y="37" font-family="system-ui, sans-serif" font-size="10" text-anchor="middle" fill="#c82f45">♦</text>
  </g>
  <g transform="rotate(16 39 34)">
    <rect x="29" y="20" width="20" height="28" rx="4" fill="url(#c8MiniCard)" stroke="#0a222d" stroke-opacity="0.4"/>
    <text x="33" y="29" font-family="system-ui, sans-serif" font-size="8" font-weight="800" fill="#16283a">Q</text>
    <text x="39" y="37" font-family="system-ui, sans-serif" font-size="10" text-anchor="middle" fill="#16283a">♣</text>
  </g>
  <rect x="22" y="16" width="21" height="30" rx="4.5" fill="url(#c8MiniCard)" stroke="#0a222d" stroke-opacity="0.5"/>
  <rect x="23.5" y="17.5" width="18" height="27" rx="3.5" fill="none" stroke="#5eead4" stroke-opacity="0.55"/>
  <text x="32.5" y="36" font-family="system-ui, sans-serif" font-size="19" font-weight="900" text-anchor="middle" fill="#0f7c74">8</text>
  <rect x="26" y="40" width="13" height="4" rx="2" fill="url(#c8MiniGold)"/>
  <circle cx="15" cy="51" r="4.5" fill="#0b232c" stroke="#5eead4" stroke-opacity="0.6"/>
  <text x="15" y="53.3" font-family="system-ui, sans-serif" font-size="5.8" font-weight="800" text-anchor="middle" fill="#7ff2e1">♣</text>
  <circle cx="32" cy="51" r="4.5" fill="#0b232c" stroke="#f6c453" stroke-opacity="0.65"/>
  <text x="32" y="53.3" font-family="system-ui, sans-serif" font-size="5.8" font-weight="800" text-anchor="middle" fill="#f6c453">♥</text>
  <circle cx="49" cy="51" r="4.5" fill="#0b232c" stroke="#5eead4" stroke-opacity="0.6"/>
  <text x="49" y="53.3" font-family="system-ui, sans-serif" font-size="5.8" font-weight="800" text-anchor="middle" fill="#7ff2e1">♠</text>
</svg>`;

export default { art, mini };
