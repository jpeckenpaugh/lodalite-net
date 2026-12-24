// Shared, dependency-free avatar recipe validation and deterministic AI recipes.
// Used by both the browser client and the Wire Worker so peers/spectators render
// the same portrait without trusting arbitrary recipe fields.

export const AVATAR_VERSION = 1;

export const AVATAR_LOOK_KEYS = [
  'top',
  'outfit',
  'glasses',
  'beard',
  'skin',
  'hair',
  'shirt',
  'pants',
  'shoes'
];

export const AVATAR_OPTIONS = Object.freeze({
  top: Object.freeze([
    'afro', 'animalEars', 'beanie', 'bob', 'bowl', 'braids', 'bunnyEars', 'buns',
    'cap', 'curly', 'halfShaved', 'longStraight', 'longWavy', 'mohawk', 'partedLong',
    'ponytail', 'short', 'shoulderLength', 'sideSwept', 'spiky', 'twinTails'
  ]),
  outfit: Object.freeze([
    'checker', 'coat', 'dress', 'hoodie', 'jacket', 'overalls', 'plain', 'stripes', 'suit', 'tie'
  ]),
  glasses: Object.freeze(['cat', 'round', 'shades', 'square', 'visor']),
  beard: Object.freeze(['full', 'goatee', 'mustache', 'stubble']),
  colors: Object.freeze({
    skin: Object.freeze(['#f4d7bd', '#edc2a0', '#d9a279', '#c08457', '#9b6238', '#74452a', '#4f2d1c']),
    hair: Object.freeze(['#241a14', '#4a2f20', '#7a4a2a', '#b47a3f', '#d9ad62', '#e8d8b0', '#c7c7c7', '#8a3a2a', '#3f4a63', '#b34f6b']),
    shirt: Object.freeze(['#f76707', '#e8590c', '#12b886', '#0ca678', '#1c7ed6', '#3b5bdb', '#7048e8', '#d6336c', '#f59f00', '#495057', '#f1f3f5']),
    pants: Object.freeze(['#2f4160', '#343a40', '#495057', '#6741d9', '#1864ab', '#087f5b', '#846358', '#212529']),
    shoes: Object.freeze(['#6741d9', '#e8590c', '#2f4160', '#f1f3f5', '#c92a2a', '#1864ab', '#212529'])
  })
});

const SEED_PATTERN = /^[A-Za-z0-9 _.-]{1,64}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS = ['skin', 'hair', 'shirt', 'pants', 'shoes'];
const VARIANT_KEYS = ['top', 'outfit', 'glasses', 'beard'];

function cleanSeed(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return SEED_PATTERN.test(trimmed) ? trimmed : '';
}

function cleanVariant(key, value) {
  if (value === 'random' || value === 'none') return value;
  if (typeof value === 'string' && AVATAR_OPTIONS[key].includes(value)) return value;
  return 'random';
}

function cleanColor(key, value) {
  if (value === 'random') return 'random';
  if (typeof value === 'string' && HEX_COLOR.test(value)) return value.toLowerCase();
  return 'random';
}

export function sanitizeAvatarLook(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const look = {};
  for (const key of VARIANT_KEYS) look[key] = cleanVariant(key, source[key]);
  for (const key of COLOR_KEYS) look[key] = cleanColor(key, source[key]);
  return look;
}

export function sanitizeAvatarRecipe(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const style = raw.style === 'voxel-bot' ? 'voxel-bot' : raw.style === 'voxel-art' ? 'voxel-art' : null;
  if (!style) return null;
  const seed = cleanSeed(raw.seed);
  if (!seed) return null;
  const recipe = { v: AVATAR_VERSION, style, seed };
  if (style === 'voxel-art') recipe.look = sanitizeAvatarLook(raw.look);
  return recipe;
}

export function parseAvatarRecipe(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      return sanitizeAvatarRecipe(JSON.parse(trimmed));
    } catch {
      return null;
    }
  }
  return sanitizeAvatarRecipe(value);
}

export function avatarRecipeKey(recipe) {
  const clean = sanitizeAvatarRecipe(recipe);
  if (!clean) return '';
  if (clean.style === 'voxel-bot') return `voxel-bot:${clean.seed}`;
  return `voxel-art:${clean.seed}:${AVATAR_LOOK_KEYS.map((key) => clean.look[key]).join('|')}`;
}

export function avatarForOpponent(gameId, opponent) {
  const game = typeof gameId === 'string' && gameId ? gameId : 'game';
  const id = opponent && typeof opponent.id === 'string' && opponent.id ? opponent.id : 'opponent';
  const seed = cleanSeed(`ai-${game}-${id}`.replace(/[^A-Za-z0-9 _.-]/g, '-').slice(0, 64)) || 'ai-opponent';
  return { v: AVATAR_VERSION, style: 'voxel-bot', seed };
}

export function defaultHumanRecipe(seed) {
  const clean = cleanSeed(seed) || 'player';
  return {
    v: AVATAR_VERSION,
    style: 'voxel-art',
    seed: clean,
    look: sanitizeAvatarLook({})
  };
}
