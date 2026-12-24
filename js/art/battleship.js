// Battleship artwork — Lodalite dark/teal/gold palette, stylized ship on a
// radar/grid sea with a gold target reticle.

export const art = `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="bs-art-sea" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15574d"/>
      <stop offset="0.55" stop-color="#0d3440"/>
      <stop offset="1" stop-color="#081c2a"/>
    </linearGradient>
    <linearGradient id="bs-art-hull" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e8f0ff"/>
      <stop offset="0.55" stop-color="#9fb2d8"/>
      <stop offset="1" stop-color="#54678f"/>
    </linearGradient>
    <linearGradient id="bs-art-deck" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#dbe6ff"/>
      <stop offset="1" stop-color="#8ea2ca"/>
    </linearGradient>
    <radialGradient id="bs-art-burst" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#fff3c4"/>
      <stop offset="0.45" stop-color="#f6c453"/>
      <stop offset="1" stop-color="#f6c453" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="bs-art-clip"><rect x="8" y="8" width="80" height="80" rx="13"/></clipPath>
  </defs>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="url(#bs-art-sea)"/>
  <g clip-path="url(#bs-art-clip)">
    <g stroke="rgba(94,234,212,.16)" stroke-width="0.8">
      <path d="M18 8v80M28 8v80M38 8v80M48 8v80M58 8v80M68 8v80M78 8v80"/>
      <path d="M8 18h80M8 28h80M8 38h80M8 48h80M8 58h80M8 68h80M8 78h80"/>
    </g>
    <g fill="none" stroke="rgba(94,234,212,.34)" stroke-width="1">
      <circle cx="48" cy="48" r="27"/>
      <circle cx="48" cy="48" r="36" stroke-dasharray="3 3"/>
    </g>
    <circle cx="72" cy="27" r="9" fill="url(#bs-art-burst)"/>
    <g fill="none" stroke="#f6c453" stroke-width="1.4" stroke-linecap="round">
      <circle cx="72" cy="27" r="4.2"/>
      <path d="M72 19.5v3M72 31.5v3M64.5 27h3M76.5 27h3"/>
    </g>
    <g transform="rotate(-9 48 56)">
      <path d="M18 56h58l-12 11H31z" fill="url(#bs-art-hull)" stroke="rgba(246,196,83,.72)" stroke-width="1.2" stroke-linejoin="round"/>
      <rect x="35" y="47" width="27" height="9" rx="2" fill="url(#bs-art-deck)" stroke="rgba(15,22,40,.5)" stroke-width="0.8"/>
      <rect x="42" y="39" width="14" height="9" rx="2" fill="#e8f0ff" stroke="rgba(15,22,40,.45)" stroke-width="0.8"/>
      <rect x="45" y="42" width="8" height="2.2" rx="1" fill="#157f74"/>
      <path d="M49 39V30" stroke="#f6c453" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M49 30h8l-2.6 3 2.6 3h-8z" fill="#f6c453"/>
      <circle cx="31" cy="50" r="4.2" fill="#b07b1e" stroke="#ffd978" stroke-width="1.1"/>
      <path d="M28 47l-6-2.2" stroke="#ffd978" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="66" cy="50" r="4.2" fill="#b07b1e" stroke="#ffd978" stroke-width="1.1"/>
      <path d="M69 47l6-2.2" stroke="#ffd978" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M22 63h50" stroke="rgba(94,234,212,.7)" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M36 67h22l-4 3H40z" fill="rgba(246,196,83,.4)"/>
    </g>
    <path d="M13 74c6-3 11-3 17 0s11 3 17 0 11-3 17 0 11 3 17 0" fill="none" stroke="rgba(159,247,234,.55)" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M16 80c5-2.6 9-2.6 14 0s9 2.6 14 0 9-2.6 14 0 9 2.6 14 0" fill="none" stroke="rgba(94,234,212,.28)" stroke-width="1.3" stroke-linecap="round"/>
  </g>
  <rect x="8" y="8" width="80" height="80" rx="13" fill="none" stroke="rgba(246,196,83,.45)" stroke-width="1.8"/>
  <path d="M18 14h60" stroke="rgba(255,255,255,.18)" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const mini = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="bs-mini-sea" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#15574d"/>
      <stop offset="1" stop-color="#081c2a"/>
    </linearGradient>
    <linearGradient id="bs-mini-hull" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e8f0ff"/>
      <stop offset="0.6" stop-color="#9fb2d8"/>
      <stop offset="1" stop-color="#54678f"/>
    </linearGradient>
    <clipPath id="bs-mini-clip"><rect x="6" y="6" width="52" height="52" rx="10"/></clipPath>
  </defs>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#bs-mini-sea)"/>
  <g clip-path="url(#bs-mini-clip)">
    <g stroke="rgba(94,234,212,.2)" stroke-width="0.8">
      <path d="M16 6v52M26 6v52M36 6v52M46 6v52"/>
      <path d="M6 16h52M6 26h52M6 36h52M6 46h52"/>
    </g>
    <circle cx="32" cy="33" r="17" fill="none" stroke="rgba(94,234,212,.3)" stroke-width="1"/>
    <circle cx="49" cy="17" r="4.6" fill="none" stroke="#f6c453" stroke-width="1.3"/>
    <path d="M49 10.5v3M49 20.5v3M42.5 17h3M52.5 17h3" stroke="#f6c453" stroke-width="1.2" stroke-linecap="round"/>
    <g transform="rotate(-8 32 36)">
      <path d="M12 36h40l-8 8H21z" fill="url(#bs-mini-hull)" stroke="rgba(246,196,83,.7)" stroke-width="1.1" stroke-linejoin="round"/>
      <rect x="24" y="30" width="18" height="6" rx="1.6" fill="#cdd9f2"/>
      <rect x="28" y="24" width="10" height="6" rx="1.6" fill="#e8f0ff"/>
      <rect x="30.5" y="26" width="5" height="1.6" rx="0.8" fill="#157f74"/>
      <path d="M33 24v-6" stroke="#f6c453" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M33 18h6l-2 2.2 2 2.2h-6z" fill="#f6c453"/>
      <circle cx="21" cy="32" r="2.8" fill="#b07b1e" stroke="#ffd978" stroke-width="0.9"/>
      <path d="M19 30l-4-1.6" stroke="#ffd978" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="44" cy="32" r="2.8" fill="#b07b1e" stroke="#ffd978" stroke-width="0.9"/>
      <path d="M46 30l4-1.6" stroke="#ffd978" stroke-width="1.4" stroke-linecap="round"/>
    </g>
    <path d="M10 48c4-2 7-2 11 0s7 2 11 0 7-2 11 0 7 2 11 0" fill="none" stroke="rgba(159,247,234,.55)" stroke-width="1.5" stroke-linecap="round"/>
  </g>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="rgba(246,196,83,.5)" stroke-width="1.8"/>
</svg>`;
