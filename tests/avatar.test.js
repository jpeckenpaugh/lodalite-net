import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    }
  };
}

globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();
const events = [];
globalThis.window = {
  dispatchEvent(event) {
    events.push(event);
    return true;
  },
  CustomEvent: globalThis.CustomEvent
};
let mediaReduced = false;
globalThis.matchMedia = () => ({
  matches: mediaReduced,
  addEventListener() {},
  removeEventListener() {}
});

const avatar = await import('../js/avatar.js');
const motion = await import('../js/avatar-motion.js');
const session = await import('../js/session.js');

function reset() {
  avatar.resetAvatarStateForTests();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  events.length = 0;
  mediaReduced = false;
  delete globalThis.document;
}

test('shared recipe validation sanitizes look and round-trips through canonical JSON', () => {
  reset();
  const recipe = avatar.createRecipe('Test Player', {
    top: 'spiky',
    outfit: 'none',
    glasses: 'round',
    beard: 'none',
    skin: '#F4D7BD',
    hair: 'not-a-color',
    shirt: '#12B886',
    pants: '#2F4160',
    shoes: '#E8590C',
    extra: 'ignored'
  });
  assert.equal(recipe.v, 1);
  assert.equal(recipe.style, 'voxel-art');
  assert.equal(recipe.seed, 'Test Player');
  assert.equal(recipe.look.top, 'spiky');
  assert.equal(recipe.look.outfit, 'none');
  assert.equal(recipe.look.glasses, 'round');
  assert.equal(recipe.look.beard, 'none');
  assert.equal(recipe.look.skin, '#f4d7bd');
  assert.equal(recipe.look.hair, 'random');
  assert.equal(recipe.look.shirt, '#12b886');
  assert.equal('extra' in recipe.look, false);
  assert.equal('extra' in recipe, false);

  assert.equal(avatar.sanitizeAvatarRecipe({ style: 'unknown', seed: 'x' }), null);
  assert.equal(avatar.sanitizeAvatarRecipe({ style: 'voxel-art', seed: 'bad/seed' }), null);
  assert.equal(avatar.sanitizeAvatarRecipe(null), null);
  assert.equal(avatar.parseAvatarRecipe('{not json'), null);

  const canonical = avatar.canonicalRecipe(recipe);
  const reparsed = avatar.parseAvatarRecipe(canonical);
  assert.deepEqual(reparsed, recipe);
  assert.equal(avatar.canonicalRecipe(reparsed), canonical);
  assert.equal(avatar.canonicalRecipe({ ...recipe, look: { ...recipe.look } }), canonical);
  assert.equal(avatar.canonicalRecipe({ style: 'nope', seed: 'x' }), '');

  const keyA = avatar.avatarRecipeKey(recipe);
  const keyB = avatar.avatarRecipeKey(JSON.parse(JSON.stringify(recipe)));
  assert.equal(keyA, keyB);

  const clone = avatar.cloneRecipe(recipe);
  assert.deepEqual(clone, recipe);
  assert.notEqual(clone, recipe);
  assert.notEqual(clone.look, recipe.look);
  clone.look.top = 'cap';
  assert.equal(recipe.look.top, 'spiky');
  assert.equal(avatar.cloneRecipe({ style: 'nope' }), null);

  const rerolled = avatar.rerollRecipe(recipe, { seed: 'Second Seed' });
  assert.equal(rerolled.seed, 'Second Seed');
  assert.deepEqual(rerolled.look, recipe.look);
  assert.notEqual(rerolled.seed, recipe.seed);

  const randomized = avatar.randomizeRecipe(recipe);
  assert.notEqual(randomized.seed, recipe.seed);
  assert.notDeepEqual(randomized.look, recipe.look);
  assert.equal(randomized.style, 'voxel-art');
  assert.equal(avatar.isValidRecipe(randomized), true);
});

test('createRecipe supports Voxel Bot recipes and rejects invalid styles', () => {
  reset();
  const bot = avatar.createRecipe({ style: 'voxel-bot', seed: 'bot-seed' });
  assert.deepEqual(bot, { v: 1, style: 'voxel-bot', seed: 'bot-seed' });
  assert.equal('look' in bot, false);
  assert.equal(avatar.isValidRecipe(bot), true);
  const fallback = avatar.createRecipe({ style: 'voxel-bot', seed: 'bad seed /?' });
  assert.equal(fallback.style, 'voxel-bot');
  assert.equal(avatar.isValidRecipe(fallback), true);
});

test('deterministic AI recipes are stable per game and opponent and use Voxel Bot', () => {
  reset();
  const a = avatar.avatarForOpponent('checkers', { id: 'regular-2' });
  const b = avatar.avatarForOpponent('checkers', { id: 'regular-2' });
  const c = avatar.avatarForOpponent('chess', { id: 'regular-2' });
  const d = avatar.avatarForOpponent('checkers', { id: 'pro-1' });
  assert.deepEqual(a, b);
  assert.equal(a.style, 'voxel-bot');
  assert.equal(a.v, 1);
  assert.equal('look' in a, false);
  assert.match(a.seed, /^[A-Za-z0-9 _.-]{1,64}$/);
  assert.notEqual(a.seed, c.seed);
  assert.notEqual(a.seed, d.seed);
  assert.deepEqual(avatar.avatarForAiOpponent('checkers', { id: 'regular-2' }), a);
  assert.equal(avatar.isValidRecipe(a), true);
  assert.equal(avatar.accentForDifficulty('easy'), avatar.AI_DIFFICULTY_ACCENTS.easy);
  assert.equal(avatar.accentForDifficulty('nope'), avatar.AI_DIFFICULTY_ACCENTS.regular);
});

test('local recipe persists versioned seed/look and getIdentity preserves session and nickname', () => {
  reset();
  globalThis.localStorage.setItem('lodalite.nickname', 'BoldAxolotl42');
  globalThis.sessionStorage.setItem('lodalite.sessionId', 'existing-session-id');

  const created = avatar.getLocalRecipe();
  assert.equal(created.v, 1);
  assert.equal(created.style, 'voxel-art');
  assert.equal(avatar.isValidRecipe(created), true);
  assert.equal(globalThis.localStorage.getItem(avatar.AVATAR_STORAGE_KEY), JSON.stringify(created));

  const stored = JSON.parse(globalThis.localStorage.getItem(avatar.AVATAR_STORAGE_KEY));
  assert.equal(stored.v, 1);
  assert.equal(stored.seed, created.seed);
  assert.equal(stored.look.top, 'random');

  const again = avatar.getLocalRecipe();
  assert.deepEqual(again, created);
  assert.notEqual(again, created);

  const identity = session.getIdentity();
  assert.equal(identity.sessionId, 'existing-session-id');
  assert.equal(identity.nickname, 'BoldAxolotl42');
  assert.deepEqual(identity.avatarRecipe, created);
  assert.deepEqual(Object.keys(identity).sort(), ['avatarRecipe', 'nickname', 'playerId', 'sessionId']);
  assert.match(identity.playerId, /^[A-Za-z0-9_-]{8,64}$/);

  let changeEvents = 0;
  const unsubscribe = avatar.onAvatarChange(() => {
    changeEvents += 1;
  });
  const edited = avatar.createRecipe('Edited Seed', { top: 'cap', shirt: '#1c7ed6' });
  const saved = avatar.saveLocalRecipe(edited);
  assert.deepEqual(saved, edited);
  assert.notEqual(saved, edited);
  assert.equal(changeEvents, 1);
  assert.equal(events.some((event) => event.type === avatar.AVATAR_CHANGE_EVENT), true);
  const lastEvent = events.findLast((event) => event.type === avatar.AVATAR_CHANGE_EVENT);
  assert.deepEqual(lastEvent.detail.recipe, edited);
  assert.deepEqual(session.getIdentity().avatarRecipe, edited);
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem(avatar.AVATAR_STORAGE_KEY)), edited);
  unsubscribe();

  assert.equal(avatar.saveLocalRecipe({ style: 'bogus', seed: 'x' }), null);
  assert.deepEqual(avatar.getLocalRecipe(), edited);

  const regenerated = avatar.resetLocalRecipe('Fresh Seed');
  assert.equal(regenerated.seed, 'Fresh Seed');
  assert.equal(regenerated.style, 'voxel-art');
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem(avatar.AVATAR_STORAGE_KEY)), regenerated);

  // Corrupt storage self-heals to a valid human recipe.
  avatar.resetAvatarStateForTests();
  globalThis.localStorage.setItem(avatar.AVATAR_STORAGE_KEY, '{broken');
  const healed = avatar.getLocalRecipe();
  assert.equal(avatar.isValidRecipe(healed), true);
  assert.equal(healed.style, 'voxel-art');
});

test('session id and nickname generation remain stable without stored values', () => {
  reset();
  const first = session.getIdentity();
  assert.equal(typeof first.sessionId, 'string');
  assert.ok(first.sessionId.length >= 16);
  assert.match(first.nickname, /^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/);
  assert.equal(avatar.isValidRecipe(first.avatarRecipe), true);
  assert.equal(session.getIdentity().sessionId, first.sessionId);
  assert.equal(session.getIdentity().nickname, first.nickname);
});

function decodedSvg(dataUrl) {
  assert.ok(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  return decodeURIComponent(dataUrl.slice('data:image/svg+xml;charset=utf-8,'.length));
}

function assertNoExternalRequests(svg) {
  const withoutNamespace = svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
  assert.equal(/https?:\/\//i.test(withoutNamespace), false, 'SVG should not contain external URLs');
  assert.equal(/dicebear\.com|creativecommons\.org/i.test(svg), false, 'metadata URLs should be stripped');
  assert.equal(/<script|<foreignObject|onload=/i.test(svg), false);
}

test('avatarSvg renders non-empty local SVGs for both styles with no external URLs', () => {
  reset();
  const art = avatar.createRecipe('Render Seed', { top: 'cap', outfit: 'hoodie', glasses: 'round', shirt: '#12b886' });
  const bot = avatar.avatarForOpponent('euchre', { id: 'easy-1' });

  const artSvg = avatar.avatarSvg(art, { size: 96 });
  const botSvg = avatar.avatarSvg(bot, { size: 96 });
  assert.ok(artSvg.startsWith('<svg'));
  assert.ok(botSvg.startsWith('<svg'));
  assert.ok(artSvg.includes('viewBox="0 0 128 128"'));
  assert.ok(botSvg.includes('viewBox="0 0 128 128"'));
  assert.ok(artSvg.includes('va-upper'));
  assert.ok(botSvg.includes('vb-upper'));
  assert.ok(artSvg.length > 1000);
  assert.ok(botSvg.length > 1000);
  assert.ok(!artSvg.includes('https://'));
  assertNoExternalRequests(artSvg);
  assertNoExternalRequests(botSvg);

  // Deterministic output and cache reuse.
  avatar.clearAvatarCache();
  assert.deepEqual(avatar.getAvatarCacheInfo(), { svgVariants: 0, dataUrlVariants: 0 });
  const first = avatar.avatarSvg(art);
  const second = avatar.avatarSvg(avatar.cloneRecipe(art));
  assert.equal(first, second);
  assert.equal(avatar.getAvatarCacheInfo().svgVariants, 1);
  avatar.avatarSvg(art, { frame: 'blink' });
  assert.equal(avatar.getAvatarCacheInfo().svgVariants, 2);

  // Look variants affect rendering.
  const altLook = avatar.createRecipe('Render Seed', { top: 'cap', outfit: 'hoodie', glasses: 'round', shirt: '#d6336c' });
  assert.notEqual(avatar.avatarSvg(altLook), first);

  // Bot accent option affects rendering without changing recipe.
  const accentSvg = avatar.avatarSvg(bot, { accent: '#f59f00' });
  assert.notEqual(accentSvg, botSvg);
  assertNoExternalRequests(accentSvg);

  const dataUrl = avatar.avatarDataUrl(art);
  assert.equal(decodedSvg(dataUrl), avatar.avatarSvg(art));
  assert.equal(avatar.avatarDataUrl(art), dataUrl);
  assert.ok(avatar.getAvatarCacheInfo().dataUrlVariants >= 1);
});

test('avatarHtml renders a safe wrapper with data URL and fallback initials', () => {
  reset();
  const recipe = avatar.createRecipe('Html Seed', { top: 'curly' });
  const html = avatar.avatarHtml(recipe, { size: 40, alt: 'Player avatar', state: 'win', t: 0.4 });
  assert.ok(html.includes('class="lodalite-avatar lodalite-avatar--voxel-art'));
  assert.ok(html.includes('role="img" aria-label="Player avatar"'));
  assert.ok(html.includes('width:40px;height:40px'));
  assert.ok(html.includes('src="data:image/svg+xml;charset=utf-8,'));
  assert.ok(html.includes('data-avatar-style="voxel-art"'));
  assert.ok(/data-avatar-frame="(default|stretch|talk|look-left)"/.test(html));
  assert.equal(/https?:\/\/(?!www\.w3\.org)/.test(html), false);
  assert.ok(!html.includes('dicebear.com'));

  const decorative = avatar.avatarHtml(recipe, { size: 24, decorative: true });
  assert.ok(decorative.includes('aria-hidden="true"'));
  assert.ok(!decorative.includes('role="img"'));

  const fallback = avatar.avatarHtml({ style: 'nope' }, { size: 48, name: 'Bold Axolotl' });
  assert.ok(fallback.includes('lodalite-avatar--fallback'));
  assert.ok(fallback.includes('data-avatar-fallback="true"'));
  assert.ok(fallback.includes('>BA<'));
  assert.ok(!fallback.includes('<img'));

  assert.equal(avatar.renderAvatar(recipe, { size: 20 }), avatar.avatarHtml(recipe, { size: 20 }));

  const target = { innerHTML: '' };
  assert.equal(avatar.renderAvatarInto(target, recipe, { size: 20 }), target);
  assert.ok(target.innerHTML.includes('lodalite-avatar'));

  assert.equal(avatar.initialsFor(''), '?');
  assert.equal(avatar.initialsFor('BoldAxolotl42'), 'BA');
  assert.equal(avatar.initialsFor('jane doe'), 'JD');
  assert.equal(avatar.initialsFor('Player'), 'PL');
});

test('animation frames differ across frame names, styles and motion states', () => {
  reset();
  const art = avatar.createRecipe('Motion Seed', { top: 'spiky' });
  const bot = avatar.avatarForOpponent('checkers', { id: 'pro-1' });

  for (const recipe of [art, bot]) {
    const frames = new Set();
    for (let i = 0; i <= 200; i += 1) frames.add(avatar.avatarFrame(recipe, 'idle', i * 0.1));
    assert.deepEqual([...frames].sort(), [...avatar.AVATAR_FRAMES].sort());
  }

  // Known idle timestamps produce blink/stretch/look/talk frames.
  assert.equal(avatar.avatarFrame(art, 'idle', 3.0), 'blink');
  assert.equal(avatar.avatarFrame(art, 'idle', 3.5), 'stretch');
  assert.equal(avatar.avatarFrame(art, 'idle', 1.2), 'look-right');
  assert.equal(avatar.avatarFrame(art, 'idle', 2.8), 'talk');
  assert.equal(avatar.avatarFrame(art, 'idle', 4.5), 'look-left');
  // Alternate call signatures.
  assert.equal(avatar.avatarFrame(art, { state: 'idle', t: 3.0 }), 'blink');
  assert.equal(avatar.avatarFrame(art, 3.0), 'blink');

  // Rendered frame SVGs are all distinct for both styles.
  for (const recipe of [art, bot]) {
    const rendered = new Map();
    for (const frame of avatar.AVATAR_FRAMES) {
      const svg = avatar.avatarSvg(recipe, { frame });
      assert.ok(svg.startsWith('<svg'));
      assertNoExternalRequests(svg);
      rendered.set(frame, svg);
    }
    assert.equal(new Set(rendered.values()).size, avatar.AVATAR_FRAMES.length, 'all frames should differ');
  }

  // Each named motion state eventually changes frames and has its expected vocabulary.
  const vocab = {};
  for (const state of avatar.AVATAR_MOTION_STATES) {
    const seen = new Set();
    for (let t = 0; t < 10; t += 0.05) seen.add(avatar.avatarFrame(art, state, t));
    vocab[state] = seen;
    assert.ok(seen.size >= 2, `${state} should animate`);
    for (const frame of seen) assert.ok(avatar.AVATAR_FRAMES.includes(frame));
  }
  assert.ok(vocab.win.has('talk'));
  assert.ok(vocab.win.has('stretch'));
  assert.ok(vocab.thinking.has('look-left'));
  assert.ok(vocab.thinking.has('look-right'));
  assert.ok(vocab.thinking.has('blink'));
  assert.ok(vocab.joining.has('stretch'));
  assert.ok(vocab.loss.has('blink'));

  // Win and loss differ at the same timestamp.
  const diff = [...Array(60).keys()].some((i) => {
    const t = i * 0.1;
    return avatar.avatarFrame(art, 'win', t) !== avatar.avatarFrame(art, 'loss', t);
  });
  assert.equal(diff, true);

  assert.equal(avatar.avatarMotionClass('win', 'talk'), 'avatar-motion avatar-motion--win avatar-frame--talk');
  assert.equal(avatar.avatarMotionClass('bogus', 'bogus'), 'avatar-motion avatar-motion--idle avatar-frame--default');
  assert.equal(motion.avatarFrame(art, 'thinking', 1.0), avatar.avatarFrame(art, 'thinking', 1.0));
});

test('reduced motion pins default frames and data-reduce-motion is respected', () => {
  reset();
  const recipe = avatar.createRecipe('Calm Seed');
  assert.equal(avatar.isReducedMotion(), false);
  assert.equal(avatar.avatarFrame(recipe, 'idle', 3.0), 'blink');

  globalThis.document = {
    documentElement: {
      getAttribute(name) {
        return name === 'data-reduce-motion' ? 'true' : null;
      },
      dataset: { reduceMotion: 'true' }
    }
  };
  assert.equal(avatar.isReducedMotion(), true);
  const html = avatar.avatarHtml(recipe, { size: 32, state: 'win', t: 0.4 });
  assert.ok(html.includes('data-avatar-frame="default"'));
  assert.ok(html.includes('avatar-frame--default'));
  delete globalThis.document;

  mediaReduced = true;
  assert.equal(avatar.isReducedMotion(), true);
  mediaReduced = false;

  // initAvatar is safe without a DOM.
  const controller = avatar.initAvatar();
  assert.equal(typeof controller.refresh, 'function');
  assert.equal(typeof controller.stop, 'function');
});

test('preload warms frame caches and respects reduced motion', async () => {
  reset();
  const art = avatar.createRecipe('Preload Seed');
  const bot = avatar.avatarForOpponent('go', { id: 'easy-1' });
  const loaded = await avatar.preloadAvatars([art, bot], { frames: ['default', 'blink', 'talk'] });
  assert.equal(loaded, 6);
  assert.equal(avatar.getAvatarCacheInfo().svgVariants >= 6, true);
  assert.equal(avatar.getAvatarCacheInfo().dataUrlVariants >= 6, true);

  avatar.clearAvatarCache();
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  const reducedCount = await avatar.preloadAvatars([art]);
  assert.equal(reducedCount, 1);
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
});

test('runtime avatar module has no CDN dependency and vendor exports both styles', () => {
  const avatarSource = readFileSync(new URL('../js/avatar.js', import.meta.url), 'utf8');
  assert.ok(!/api\.dicebear\.com|cdn\.jsdelivr|unpkg\.com|cdnjs/.test(avatarSource));
  assert.ok(avatarSource.includes('./vendor/dicebear-voxel.js'));
  assert.equal(avatar.AVATAR_STYLES.includes('voxel-art'), true);
  assert.equal(avatar.AVATAR_STYLES.includes('voxel-bot'), true);
  assert.equal(avatar.AVATAR_STYLES.includes('clay'), false);
});
