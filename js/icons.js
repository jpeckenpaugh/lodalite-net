// Shared inline SVG icons (no external assets).
// Generated from pinned local Iconify packages by scripts/build-assets.mjs.
import {
  ICONS as GENERATED_ICONS,
  EMBLEMS,
  ILLUSTRATIONS
} from './generated-icons.js';

// Preserve the existing icon(name) API and local icon names.
export const ICONS = { ...GENERATED_ICONS };

export { EMBLEMS, ILLUSTRATIONS };

export function icon(name) {
  return ICONS[name] || '';
}

// Game-icons emblems (categories, tokens, game motifs), inline SVG.
export function emblem(name) {
  return EMBLEMS[name] || '';
}

// Fluent Emoji illustrations (category/filter/empty-state surfaces), inline SVG.
export function illustration(name) {
  return ILLUSTRATIONS[name] || '';
}
