#!/usr/bin/env node
// Repeatable local artwork pipeline for Lodalite.
//
// Reads ONLY pinned local Iconify packages (no network) and publishes:
//   - assets/icons/ui/*.svg        (Lucide, stroke UI icons)
//   - assets/icons/emblems/*.svg   (Game-icons, filled emblems)
//   - assets/illustrations/*.svg   (Fluent Emoji, color illustrations)
//   - js/generated-icons.js        (inline SVG strings + manifest)
//   - js/credits.js                (structured credits for Settings -> Credits)
//   - assets/ATTRIBUTION.md        (source/author/version/license/notices/mods)
//
// Run: node scripts/build-assets.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONIFY_DIR = path.join(ROOT, 'node_modules', '@iconify-json');
const ASSETS_DIR = path.join(ROOT, 'assets');
const OUT_UI_DIR = path.join(ASSETS_DIR, 'icons', 'ui');
const OUT_EMBLEM_DIR = path.join(ASSETS_DIR, 'icons', 'emblems');
const OUT_ILLUSTRATION_DIR = path.join(ASSETS_DIR, 'illustrations');
const OUT_GENERATED_JS = path.join(ROOT, 'js', 'generated-icons.js');
const OUT_CREDITS_JS = path.join(ROOT, 'js', 'credits.js');
const OUT_ATTRIBUTION = path.join(ASSETS_DIR, 'ATTRIBUTION.md');

// ---------------------------------------------------------------------------
// Selection. Edit these tables to change what is published, then re-run.
// ---------------------------------------------------------------------------

// Local icon name -> Iconify Lucide name. `icon(name)` keeps this local API.
const UI_ICONS = {
  gem: 'gem',
  users: 'users',
  settings: 'settings',
  fullscreen: 'maximize',
  fullscreenExit: 'minimize',
  share: 'share-2',
  leave: 'log-out',
  close: 'x',
  plus: 'plus',
  invite: 'user-plus',
  eye: 'eye',
  chevronDown: 'chevron-down',
  chevronLeft: 'chevron-left',
  chevronRight: 'chevron-right',
  copy: 'copy',
  more: 'ellipsis',
  search: 'search',
  heart: 'heart',
  star: 'star',
  filter: 'filter',
  book: 'book-open',
  play: 'play',
  robot: 'bot',
  user: 'user',
  shuffle: 'shuffle',
  check: 'check',
  x: 'x',
  clock: 'clock',
  sparkles: 'sparkles',
  dice: 'dices',
  cards: 'playing-cards',
  grid: 'layout-grid',
  puzzle: 'puzzle',
  trophy: 'trophy',
  edit: 'pencil',
  save: 'save',
  palette: 'palette',
  arrowLeft: 'arrow-left',
  arrowRight: 'arrow-right',
  volume: 'volume-2',
  info: 'info'
};

// Local emblem name -> Iconify Game-icons name. Categories, tokens, game emblems.
const GAME_EMBLEMS = {
  board: 'empty-chessboard',
  cards: 'card-play',
  puzzles: 'jigsaw-piece',
  dice: 'dice-six-faces-five',
  words: 'quill-ink',
  'chess-king': 'chess-king',
  'chess-queen': 'chess-queen',
  'chess-knight': 'chess-knight',
  'chess-pawn': 'chess-pawn',
  'chess-rook': 'chess-rook',
  meeple: 'meeple',
  'meeple-group': 'meeple-group',
  token: 'token',
  crown: 'crown',
  trophy: 'laurels-trophy',
  'diamond-trophy': 'diamond-trophy',
  'dice-random': 'perspective-dice-six-faces-random',
  'dice-twenty': 'dice-twenty-faces-twenty',
  'card-joker': 'card-joker',
  dominoes: 'domino-tiles',
  backgammon: 'backgammon',
  abacus: 'abacus',
  scroll: 'scroll-unfurled',
  bullseye: 'bullseye',
  puzzle: 'puzzle'
};

// Local illustration name -> Iconify Fluent Emoji name. Color surfaces.
const ILLUSTRATIONS = {
  all: 'video-game',
  board: 'chess-pawn',
  cards: 'joker',
  puzzles: 'puzzle-piece',
  dice: 'game-die',
  words: 'open-book',
  favorites: 'glowing-star',
  ai: 'robot',
  empty: 'sparkles',
  trophy: 'trophy',
  brand: 'gem-stone',
  avatar: 'artist-palette'
};

// ---------------------------------------------------------------------------
// Source metadata
// ---------------------------------------------------------------------------

const SOURCES = {
  lucide: {
    set: 'lucide',
    packageName: '@iconify-json/lucide',
    displayName: 'Lucide',
    usage: 'HUD, settings, player list, invites, sharing, favorites, rules, spectator actions, and discovery controls',
    notices:
      'ISC License. Include the copyright notice and permission notice in copies of the software; the local wrapper/selection is distributed under the project license.',
    modifications:
      'Selected icons extracted from the pinned Iconify JSON package, wrapped in local inline SVG markup with class="icon-svg", viewBox, aria-hidden, and focusable attributes; published as standalone SVG files and inline strings in js/generated-icons.js.'
  },
  'game-icons': {
    set: 'game-icons',
    packageName: '@iconify-json/game-icons',
    displayName: 'Game-icons.net',
    usage: 'Game and category emblems, dice, tokens, and board/card motifs',
    notices:
      'CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/). Attribution to the original Game-icons.net authors is required. The pinned Iconify package does not include per-icon author names, so this build credits the GameIcons collective (https://game-icons.net/); consult game-icons.net for individual icon authors.',
    modifications:
      'Selected icons extracted from the pinned Iconify JSON package, wrapped in local inline SVG markup with class="emblem-svg", viewBox, aria-hidden, and focusable attributes; published as standalone SVG files and inline strings in js/generated-icons.js.'
  },
  'fluent-emoji': {
    set: 'fluent-emoji',
    packageName: '@iconify-json/fluent-emoji',
    displayName: 'Fluent Emoji',
    usage: 'Selected color illustrations for category, filter, and empty-state surfaces',
    notices:
      'MIT License. Copyright (c) Microsoft Corporation. Include the copyright and permission notice in copies of the artwork.',
    modifications:
      'Selected illustrations extracted from the pinned Iconify JSON package; SVG element IDs and url(#id)/href references prefixed with a deterministic lodalite-<key>- namespace to avoid inline collisions; wrapped in local inline SVG markup with class="illustration-svg", viewBox, aria-hidden, and focusable attributes; published as standalone SVG files and inline strings in js/generated-icons.js.'
  }
};

// Related credits not built by this script (avatar pipeline is owned separately),
// but surfaced in Settings -> Credits so all required notices are reachable.
const DICEBEAR_CREDITS = (() => {
  const readPkg = (name) => {
    const file = path.join(ROOT, 'node_modules', '@dicebear', name, 'package.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const core = readPkg('core');
  const styles = readPkg('styles');
  const entries = [];
  if (styles) {
    entries.push({
      id: 'dicebear-styles',
      name: 'DiceBear Voxel Art and Voxel Bot avatar styles',
      author: 'DiceBear',
      authorUrl: styles.homepage || 'https://www.dicebear.com',
      packageName: '@dicebear/styles',
      packageVersion: styles.version,
      license: 'CC0 1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      homepage: 'https://www.dicebear.com/styles/',
      sourceUrl: 'https://github.com/dicebear/styles',
      usage: 'Human Voxel Art and AI Voxel Bot avatar portraits',
      notices:
        'Voxel Art and Voxel Bot styles are dedicated to the public domain under CC0 1.0 per @dicebear/styles LICENSE.md; each style is verified separately.',
      modifications:
        'Styles bundled locally by scripts/build-avatars.mjs into js/vendor/dicebear-voxel.js; no runtime CDN requests.',
      assets: ['voxel-art', 'voxel-bot'],
      assetCount: 2,
      links: [
        { label: 'DiceBear styles', url: 'https://www.dicebear.com/styles/' },
        { label: 'Source repository', url: 'https://github.com/dicebear/styles' },
        { label: 'CC0 1.0 license', url: 'https://creativecommons.org/publicdomain/zero/1.0/' }
      ]
    });
  }
  if (core) {
    entries.push({
      id: 'dicebear-core',
      name: 'DiceBear Core',
      author: 'Florian Körner',
      authorUrl: 'https://www.dicebear.com',
      packageName: '@dicebear/core',
      packageVersion: core.version,
      license: 'MIT',
      licenseUrl: 'https://github.com/dicebear/dicebear/blob/main/LICENSE',
      homepage: 'https://www.dicebear.com',
      sourceUrl: 'https://github.com/dicebear/dicebear',
      usage: 'Local DiceBear rendering engine for avatar portraits',
      notices: 'MIT License. Copyright (c) Florian Körner.',
      modifications: 'Bundled locally by scripts/build-avatars.mjs into js/vendor/dicebear-voxel.js.',
      assets: [],
      assetCount: 0,
      links: [
        { label: 'DiceBear', url: 'https://www.dicebear.com' },
        { label: 'Source repository', url: 'https://github.com/dicebear/dicebear' },
        { label: 'MIT license', url: 'https://github.com/dicebear/dicebear/blob/main/LICENSE' }
      ]
    });
  }
  return entries;
})();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function loadSet(setName) {
  const dir = path.join(ICONIFY_DIR, setName);
  const iconsPath = path.join(dir, 'icons.json');
  if (!fs.existsSync(iconsPath)) {
    throw new Error(
      `Missing pinned Iconify package ${setName} at ${path.relative(ROOT, iconsPath)}. Run npm install.`
    );
  }
  const data = readJson(iconsPath);
  const pkg = readJson(path.join(dir, 'package.json'));
  const info = readJson(path.join(dir, 'info.json'));
  return { data, pkg, info };
}

function resolveIcon(setData, iconName, setName) {
  const { data } = setData;
  const direct = data.icons?.[iconName];
  if (direct) {
    return {
      body: direct.body,
      width: direct.width || data.width || 24,
      height: direct.height || data.height || 24,
      sourceIcon: iconName
    };
  }
  const alias = data.aliases?.[iconName];
  if (alias?.parent) {
    const base = resolveIcon(setData, alias.parent, setName);
    let body = base.body;
    const transform = [];
    if (alias.hFlip) transform.push('translate(100%, 0) scale(-1, 1)');
    if (alias.vFlip) transform.push('translate(0, 100%) scale(1, -1)');
    if (alias.rotate) transform.push(`rotate(${alias.rotate}%)`);
    if (transform.length) {
      const w = base.width;
      const h = base.height;
      body = `<g transform="${transform.join(' ')}" transform-origin="${w / 2} ${h / 2}">${body}</g>`;
    }
    return { ...base, body, sourceIcon: alias.parent };
  }
  throw new Error(`Icon "${iconName}" not found in @iconify-json/${setName}@${setData.pkg.version}`);
}

function assertSafeSourceMarkup(body, set, name) {
  const bad = [
    /https?:\/\//i,
    /<script\b/i,
    /<foreignObject\b/i,
    /<image\b/i,
    /\son[a-z]+\s*=/i,
    /javascript:/i
  ];
  for (const re of bad) {
    if (re.test(body)) {
      throw new Error(`Refusing unsafe/external markup in ${set}:${name} (${re})`);
    }
  }
}

function namespaceIds(body, prefix) {
  const ids = new Set();
  const idRe = /(?<![-\w:])id="([^"]+)"/g;
  let match;
  while ((match = idRe.exec(body))) ids.add(match[1]);
  if (!ids.size) return body;
  let out = body;
  for (const id of ids) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const prefixed = `${prefix}${id}`;
    out = out.replace(new RegExp(`(?<![-\\w:])id="${esc}"`, 'g'), `id="${prefixed}"`);
    out = out.replace(new RegExp(`url\\(#${esc}\\)`, 'g'), `url(#${prefixed})`);
    out = out.replace(new RegExp(`(href|xlink:href)="#${esc}"`, 'g'), `$1="#${prefixed}"`);
  }
  return out;
}

const escapeTable = (value) => String(value).replace(/\|/g, '\\|').replace(/\n/g, ' ');

const xmlAttr = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const svgFile = (body, width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">${body}</svg>\n`;

const inlineSvg = (body, width, height, className) =>
  `<svg class="${className}" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">${body}</svg>`;

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function writeSvg(dir, name, contents) {
  fs.writeFileSync(path.join(dir, `${name}.svg`), contents);
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const sets = {
  lucide: loadSet('lucide'),
  'game-icons': loadSet('game-icons'),
  'fluent-emoji': loadSet('fluent-emoji')
};

ensureCleanDir(OUT_UI_DIR);
ensureCleanDir(OUT_EMBLEM_DIR);
ensureCleanDir(OUT_ILLUSTRATION_DIR);

const manifest = { ui: [], emblems: [], illustrations: [] };
const uiInline = {};
const emblemInline = {};
const illustrationInline = {};

// --- UI icons (Lucide) ---
for (const [localName, sourceIcon] of Object.entries(UI_ICONS)) {
  const set = sets.lucide;
  const resolved = resolveIcon(set, sourceIcon, 'lucide');
  assertSafeSourceMarkup(resolved.body, 'lucide', sourceIcon);
  const body = namespaceIds(resolved.body, `lodalite-ui-${localName}-`);
  const file = `assets/icons/ui/${localName}.svg`;
  writeSvg(OUT_UI_DIR, localName, svgFile(body, resolved.width, resolved.height));
  uiInline[localName] = inlineSvg(body, resolved.width, resolved.height, 'icon-svg');
  manifest.ui.push({
    kind: 'ui',
    id: localName,
    source: 'lucide',
    sourceIcon: resolved.sourceIcon,
    file,
    width: resolved.width,
    height: resolved.height
  });
}

// --- Emblems (Game-icons) ---
for (const [localName, sourceIcon] of Object.entries(GAME_EMBLEMS)) {
  const set = sets['game-icons'];
  const resolved = resolveIcon(set, sourceIcon, 'game-icons');
  assertSafeSourceMarkup(resolved.body, 'game-icons', sourceIcon);
  const body = namespaceIds(resolved.body, `lodalite-emblem-${localName}-`);
  const file = `assets/icons/emblems/${localName}.svg`;
  writeSvg(OUT_EMBLEM_DIR, localName, svgFile(body, resolved.width, resolved.height));
  emblemInline[localName] = inlineSvg(body, resolved.width, resolved.height, 'emblem-svg');
  manifest.emblems.push({
    kind: 'emblem',
    id: localName,
    source: 'game-icons',
    sourceIcon: resolved.sourceIcon,
    file,
    width: resolved.width,
    height: resolved.height
  });
}

// --- Illustrations (Fluent Emoji) ---
for (const [localName, sourceIcon] of Object.entries(ILLUSTRATIONS)) {
  const set = sets['fluent-emoji'];
  const resolved = resolveIcon(set, sourceIcon, 'fluent-emoji');
  assertSafeSourceMarkup(resolved.body, 'fluent-emoji', sourceIcon);
  const body = namespaceIds(resolved.body, `lodalite-illustration-${localName}-`);
  const file = `assets/illustrations/${localName}.svg`;
  writeSvg(OUT_ILLUSTRATION_DIR, localName, svgFile(body, resolved.width, resolved.height));
  illustrationInline[localName] = inlineSvg(body, resolved.width, resolved.height, 'illustration-svg');
  manifest.illustrations.push({
    kind: 'illustration',
    id: localName,
    source: 'fluent-emoji',
    sourceIcon: resolved.sourceIcon,
    file,
    width: resolved.width,
    height: resolved.height
  });
}

// ---------------------------------------------------------------------------
// js/generated-icons.js
// ---------------------------------------------------------------------------

const jsLiteral = (value, indent = 0) => JSON.stringify(value, null, 2).replace(/\n/g, `\n${' '.repeat(indent)}`);

const packageVersions = {
  '@iconify-json/lucide': sets.lucide.pkg.version,
  '@iconify-json/game-icons': sets['game-icons'].pkg.version,
  '@iconify-json/fluent-emoji': sets['fluent-emoji'].pkg.version
};

const generatedJs = `// Generated by scripts/build-assets.mjs from pinned local Iconify packages.
// Do not edit by hand. Re-run: node scripts/build-assets.mjs

export const PACKAGE_VERSIONS = ${jsLiteral(packageVersions)};

export const ASSET_MANIFEST = ${jsLiteral(manifest)};

// Lucide UI/HUD icons (stroke, currentColor, 24x24).
export const ICONS = ${jsLiteral(uiInline)};

// Game-icons emblems (filled, currentColor, 512x512).
export const EMBLEMS = ${jsLiteral(emblemInline)};

// Fluent Emoji illustrations (color, 32x32, namespaced gradient/filter IDs).
export const ILLUSTRATIONS = ${jsLiteral(illustrationInline)};

export default { ICONS, EMBLEMS, ILLUSTRATIONS, ASSET_MANIFEST, PACKAGE_VERSIONS };
`;

fs.writeFileSync(OUT_GENERATED_JS, generatedJs);

// ---------------------------------------------------------------------------
// js/credits.js
// ---------------------------------------------------------------------------

const manifestBySource = {
  lucide: manifest.ui,
  'game-icons': manifest.emblems,
  'fluent-emoji': manifest.illustrations
};

const iconifyCredits = Object.entries(SOURCES).map(([id, def]) => {
  const set = sets[def.set];
  const license = set.info.license || {};
  const author = set.info.author || {};
  const assets = manifestBySource[id] || [];
  const sourceLinks = [
    { label: set.info.name || def.displayName, url: set.pkg.homepage || author.url || '' },
    { label: 'Iconify set browser', url: `https://icon-sets.iconify.design/${def.set}/` }
  ];
  if (author.url && author.url !== set.pkg.homepage) {
    sourceLinks.push({ label: `${author.name} repository`, url: author.url });
  }
  if (license.url) sourceLinks.push({ label: `${license.spdx || license.title} license`, url: license.url });
  return {
    id,
    name: set.info.name || def.displayName,
    author: author.name || set.info.name || def.displayName,
    authorUrl: author.url || set.pkg.homepage || '',
    packageName: def.packageName,
    packageVersion: set.pkg.version,
    license: license.spdx || license.title || set.pkg.license || 'Unknown',
    licenseTitle: license.title || license.spdx || set.pkg.license || 'Unknown',
    licenseUrl: license.url || set.pkg.homepage || '',
    homepage: set.pkg.homepage || author.url || '',
    sourceUrl: author.url || set.pkg.homepage || '',
    usage: def.usage,
    notices: def.notices,
    modifications: def.modifications,
    assetCount: assets.length,
    assets: assets.map((item) => item.id),
    links: sourceLinks.filter((link) => link.url)
  };
});

const allCredits = [...iconifyCredits, ...DICEBEAR_CREDITS];

const licenseMap = new Map();
for (const credit of allCredits) {
  const key = credit.license;
  if (!licenseMap.has(key)) {
    licenseMap.set(key, {
      id: key,
      name: credit.licenseTitle || key,
      url: credit.licenseUrl || '',
      sources: []
    });
  }
  licenseMap.get(key).sources.push(credit.id);
}
const licenseList = [...licenseMap.values()];

const creditsJs = `// Generated by scripts/build-assets.mjs. Do not edit by hand.
// Structured credits for Settings -> Credits (identity UI renders these).

export const CREDITS = ${jsLiteral(allCredits)};

export const CREDIT_SOURCES = CREDITS;

export const LICENSES = ${jsLiteral(licenseList)};

export default CREDITS;
`;

fs.writeFileSync(OUT_CREDITS_JS, creditsJs);

// ---------------------------------------------------------------------------
// assets/ATTRIBUTION.md
// ---------------------------------------------------------------------------

const sourceSections = Object.entries(SOURCES).map(([id, def]) => {
  const set = sets[def.set];
  const info = set.info;
  const license = info.license || {};
  const author = info.author || {};
  return [
    `### ${def.displayName} (\`${id}\`)`,
    '',
    `- **Source:** ${def.packageName}@${set.pkg.version} (Iconify JSON package)`,
    `- **Upstream project:** ${def.displayName} — ${set.pkg.homepage || author.url}`,
    `- **Author:** ${author.name || def.displayName}${author.url ? ` — ${author.url}` : ''}`,
    `- **Package version:** ${set.pkg.version}`,
    `- **Artwork license:** ${license.title || license.spdx || set.pkg.license}${license.spdx ? ` (SPDX: ${license.spdx})` : ''}${license.url ? ` — ${license.url}` : ''}`,
    `- **Required notices:** ${def.notices}`,
    `- **Modifications:** ${def.modifications}`,
    `- **Selected count:** ${manifestBySource[id].length} (${def.usage})`,
    ''
  ].join('\n');
});

const assetRows = [];
for (const item of manifest.ui) {
  const set = sets.lucide;
  assetRows.push({
    ...item,
    sourceName: set.info.name,
    author: set.info.author?.name || set.info.name,
    package: `${SOURCES.lucide.packageName}@${set.pkg.version}`,
    license: set.info.license?.spdx || set.info.license?.title,
    modifications:
      'Wrapped in inline SVG markup; class="icon-svg"; viewBox preserved; aria-hidden/focusable added.'
  });
}
for (const item of manifest.emblems) {
  const set = sets['game-icons'];
  assetRows.push({
    ...item,
    sourceName: set.info.name,
    author: set.info.author?.name || set.info.name,
    package: `${SOURCES['game-icons'].packageName}@${set.pkg.version}`,
    license: set.info.license?.spdx || set.info.license?.title,
    modifications:
      'Wrapped in inline SVG markup; class="emblem-svg"; viewBox preserved; aria-hidden/focusable added.'
  });
}
for (const item of manifest.illustrations) {
  const set = sets['fluent-emoji'];
  assetRows.push({
    ...item,
    sourceName: set.info.name,
    author: set.info.author?.name || set.info.name,
    package: `${SOURCES['fluent-emoji'].packageName}@${set.pkg.version}`,
    license: set.info.license?.spdx || set.info.license?.title,
    modifications:
      'IDs/references prefixed lodalite-illustration-<key>-; wrapped in inline SVG markup; class="illustration-svg"; viewBox preserved; aria-hidden/focusable added.'
  });
}

const relatedDicebear = DICEBEAR_CREDITS.map(
  (credit) =>
    `- **${credit.name}** — ${credit.packageName}@${credit.packageVersion}; author: ${credit.author}; license: ${credit.license} (${credit.licenseUrl}). ${credit.notices}`
).join('\n');

const attribution = `# Local artwork attribution

Generated by \`scripts/build-assets.mjs\`. Do not edit by hand; update the selection
tables in the build script and re-run \`node scripts/build-assets.mjs\`.

This file covers every selected asset published under \`assets/icons/\` and
\`assets/illustrations/\`, plus inline copies in \`js/generated-icons.js\`.
Runtime markup is generated locally and makes no external asset requests.

## Summary

| Output | Count | Source |
| --- | ---: | --- |
| \`assets/icons/ui/*.svg\` | ${manifest.ui.length} | Lucide via \`@iconify-json/lucide@${sets.lucide.pkg.version}\` |
| \`assets/icons/emblems/*.svg\` | ${manifest.emblems.length} | Game-icons.net via \`@iconify-json/game-icons@${sets['game-icons'].pkg.version}\` |
| \`assets/illustrations/*.svg\` | ${manifest.illustrations.length} | Fluent Emoji via \`@iconify-json/fluent-emoji@${sets['fluent-emoji'].pkg.version}\` |
| **Total** | **${assetRows.length}** | |

## Sources, licenses, notices, and modifications

${sourceSections.join('\n')}

## Selected assets

| Kind | Local ID | Output file | Source | Upstream icon | Author | Package | License | Modifications |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${assetRows
  .map(
    (row) =>
      `| ${row.kind} | \`${escapeTable(row.id)}\` | \`${row.file}\` | ${escapeTable(row.sourceName)} | \`${escapeTable(row.sourceIcon)}\` | ${escapeTable(row.author)} | \`${row.package}\` | ${escapeTable(row.license)} | ${escapeTable(row.modifications)} |`
  )
  .join('\n')}

## Related avatar credits (owned by the avatar pipeline)

These assets are not selected by this icon build, but are included in
Settings → Credits via \`js/credits.js\`:

${relatedDicebear}
`;

fs.writeFileSync(OUT_ATTRIBUTION, attribution);

console.log(
  `Built ${manifest.ui.length} UI icons, ${manifest.emblems.length} emblems, ${manifest.illustrations.length} illustrations (${assetRows.length} assets).`
);
console.log(`Wrote ${path.relative(ROOT, OUT_GENERATED_JS)}, ${path.relative(ROOT, OUT_CREDITS_JS)}, ${path.relative(ROOT, OUT_ATTRIBUTION)}`);
