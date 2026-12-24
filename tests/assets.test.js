import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ICONS,
  EMBLEMS,
  ILLUSTRATIONS,
  icon,
  emblem,
  illustration
} from '../js/icons.js';
import {
  ASSET_MANIFEST,
  PACKAGE_VERSIONS
} from '../js/generated-icons.js';
import CREDITS, { CREDIT_SOURCES, LICENSES } from '../js/credits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const REQUIRED_ICONS = [
  // Existing names that must be preserved.
  'gem',
  'users',
  'settings',
  'fullscreen',
  'fullscreenExit',
  'share',
  'leave',
  'close',
  'plus',
  'invite',
  'eye',
  'chevronDown',
  'chevronLeft',
  'chevronRight',
  'copy',
  'more',
  // New names for discovery / identity surfaces.
  'search',
  'heart',
  'star',
  'filter',
  'book',
  'play',
  'robot',
  'user',
  'shuffle',
  'check',
  'x',
  'clock',
  'sparkles',
  'dice',
  'cards',
  'grid',
  'puzzle',
  'trophy',
  'edit',
  'save',
  'palette',
  'arrowLeft',
  'arrowRight',
  'volume',
  'info'
];

const EXPECTED_SOURCES = ['lucide', 'game-icons', 'fluent-emoji'];
const EXPECTED_CREDIT_IDS = [...EXPECTED_SOURCES, 'dicebear-styles', 'dicebear-core'];

const listSvgFiles = (relDir) =>
  fs
    .readdirSync(path.join(ROOT, relDir))
    .filter((name) => name.endsWith('.svg'))
    .map((name) => `${relDir}/${name}`)
    .sort();

function assertNoExternalUrls(markup, label) {
  const checks = [
    [/https?:\/\//i, 'http(s) URL'],
    [/(?:href|src)\s*=\s*["'](?:https?:)?\/\//i, 'external href/src'],
    [/url\(\s*["']?(?:https?:)?\/\//i, 'external CSS url()'],
    [/@import\b/i, 'CSS @import'],
    [/javascript:/i, 'javascript: URL'],
    [/<script\b/i, '<script>'],
    [/<image\b/i, '<image>'],
    [/<foreignObject\b/i, '<foreignObject>'],
    [/\son[a-z]+\s*=/i, 'inline event handler']
  ];
  for (const [re, kind] of checks) {
    assert.ok(!re.test(markup), `${label} must not contain ${kind}`);
  }
}

function assertInlineSvg(markup, className, label) {
  assert.equal(typeof markup, 'string', `${label} must be a string`);
  assert.ok(markup.length > 30, `${label} must be non-empty`);
  assert.ok(markup.startsWith(`<svg class="${className}"`), `${label} should open with class="${className}"`);
  assert.ok(markup.endsWith('</svg>'), `${label} should close with </svg>`);
  assert.match(markup, /viewBox="0 0 \d+ \d+"/, `${label} should include a viewBox`);
  assert.match(markup, /aria-hidden="true"/, `${label} should be aria-hidden`);
  assert.match(markup, /focusable="false"/, `${label} should be non-focusable`);
  const inner = markup.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  assert.ok(inner.trim().length > 0, `${label} must have non-empty SVG body`);
  assertNoExternalUrls(markup, label);
}

test('asset pipeline outputs exist', () => {
  for (const rel of [
    'scripts/build-assets.mjs',
    'js/icons.js',
    'js/generated-icons.js',
    'js/credits.js',
    'assets/ATTRIBUTION.md',
    'assets/icons/ui',
    'assets/icons/emblems',
    'assets/illustrations'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `${rel} should exist`);
  }
});

test('all required icon names resolve to non-empty inline SVG', () => {
  assert.equal(REQUIRED_ICONS.length, 41);
  for (const name of REQUIRED_ICONS) {
    assert.ok(Object.hasOwn(ICONS, name), `ICONS should include "${name}"`);
    assertInlineSvg(ICONS[name], 'icon-svg', `icon("${name}")`);
    assert.equal(icon(name), ICONS[name], `icon("${name}") should return ICONS entry`);
  }
  // Every generated icon entry is valid, not only the required subset.
  for (const [name, markup] of Object.entries(ICONS)) {
    assertInlineSvg(markup, 'icon-svg', `ICONS.${name}`);
  }
  assert.equal(icon('does-not-exist'), '');
  assert.equal(emblem('does-not-exist'), '');
  assert.equal(illustration('does-not-exist'), '');
});

test('emblems and illustrations resolve to non-empty inline SVG', () => {
  assert.ok(Object.keys(EMBLEMS).length >= 20, 'expected a useful emblem set');
  assert.ok(Object.keys(ILLUSTRATIONS).length >= 10, 'expected a useful illustration set');
  for (const [name, markup] of Object.entries(EMBLEMS)) {
    assertInlineSvg(markup, 'emblem-svg', `EMBLEMS.${name}`);
    assert.equal(emblem(name), markup);
  }
  for (const [name, markup] of Object.entries(ILLUSTRATIONS)) {
    assertInlineSvg(markup, 'illustration-svg', `ILLUSTRATIONS.${name}`);
    assert.equal(illustration(name), markup);
  }
});

test('runtime icon markup has no external URLs or unnamespaced ID collisions', () => {
  const allInline = [
    ...Object.entries(ICONS).map(([k, v]) => [`ICONS.${k}`, v]),
    ...Object.entries(EMBLEMS).map(([k, v]) => [`EMBLEMS.${k}`, v]),
    ...Object.entries(ILLUSTRATIONS).map(([k, v]) => [`ILLUSTRATIONS.${k}`, v])
  ];
  const seenIds = new Map();
  for (const [label, markup] of allInline) {
    assertNoExternalUrls(markup, label);
    assert.ok(!/\sxmlns=/.test(markup), `${label} inline markup should not need xmlns`);
    const ids = [...markup.matchAll(/(?<![-\w:])id="([^"]+)"/g)].map((m) => m[1]);
    const refs = [...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    const hrefRefs = [...markup.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    for (const id of ids) {
      assert.ok(id.startsWith('lodalite-'), `${label} id "${id}" must be namespaced`);
      assert.ok(!seenIds.has(id), `duplicate inline SVG id "${id}" in ${label} and ${seenIds.get(id)}`);
      seenIds.set(id, label);
    }
    for (const ref of [...refs, ...hrefRefs]) {
      assert.ok(ids.includes(ref), `${label} references missing id "${ref}"`);
    }
  }
});

test('published SVG files match the manifest with clean directories', () => {
  const expectations = [
    ['ui', 'assets/icons/ui', 'icon-svg', 'Lucide'],
    ['emblems', 'assets/icons/emblems', 'emblem-svg', 'Game-icons'],
    ['illustrations', 'assets/illustrations', 'illustration-svg', 'Fluent']
  ];
  let total = 0;
  for (const [kind, dir, , label] of expectations) {
    const items = ASSET_MANIFEST[kind];
    assert.ok(Array.isArray(items) && items.length > 0, `${kind} manifest should be populated`);
    const expectedFiles = items.map((item) => item.file).sort();
    assert.deepEqual(listSvgFiles(dir), expectedFiles, `${dir} should contain exactly the selected ${label} assets`);
    for (const item of items) {
      assert.equal(item.file, `${dir}/${item.id}.svg`, `${kind} ${item.id} output path`);
      const svg = read(item.file);
      assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), `${item.file} should be standalone SVG`);
      assert.match(svg, new RegExp(`viewBox="0 0 ${item.width} ${item.height}"`), `${item.file} viewBox`);
      assert.ok(svg.trimEnd().endsWith('</svg>'), `${item.file} should close`);
      const withoutXmlns = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
      assertNoExternalUrls(withoutXmlns, item.file);
      total += 1;
    }
  }
  assert.equal(total, Object.keys(ICONS).length + Object.keys(EMBLEMS).length + Object.keys(ILLUSTRATIONS).length);
  assert.equal(ASSET_MANIFEST.ui.length, Object.keys(ICONS).length);
  assert.equal(ASSET_MANIFEST.emblems.length, Object.keys(EMBLEMS).length);
  assert.equal(ASSET_MANIFEST.illustrations.length, Object.keys(ILLUSTRATIONS).length);
});

test('generated manifest matches installed pinned packages', () => {
  for (const [pkg, version] of Object.entries(PACKAGE_VERSIONS)) {
    const installed = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8')
    ).version;
    assert.equal(version, installed, `${pkg} version should match installed package`);
  }
  const sets = {};
  for (const source of EXPECTED_SOURCES) {
    const pkgName = `@iconify-json/${source}`;
    const data = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'node_modules', pkgName, 'icons.json'), 'utf8')
    );
    sets[source] = data;
  }
  for (const item of [...ASSET_MANIFEST.ui, ...ASSET_MANIFEST.emblems, ...ASSET_MANIFEST.illustrations]) {
    const data = sets[item.source];
    assert.ok(data, `known source ${item.source}`);
    assert.ok(
      Object.hasOwn(data.icons || {}, item.sourceIcon) || Object.hasOwn(data.aliases || {}, item.sourceIcon),
      `${item.source} icon "${item.sourceIcon}" should exist in pinned package`
    );
  }
});

test('ATTRIBUTION.md covers every selected asset and source', () => {
  const md = read('assets/ATTRIBUTION.md');
  assert.match(md, /Generated by `scripts\/build-assets\.mjs`/);
  for (const phrase of ['Source:', 'Author:', 'Package version:', 'Artwork license:', 'Required notices:', 'Modifications:']) {
    assert.ok(md.includes(phrase), `attribution should document ${phrase}`);
  }
  const counts = {
    lucide: ASSET_MANIFEST.ui.length,
    'game-icons': ASSET_MANIFEST.emblems.length,
    'fluent-emoji': ASSET_MANIFEST.illustrations.length
  };
  for (const source of EXPECTED_SOURCES) {
    const pkgName = `@iconify-json/${source}`;
    const version = PACKAGE_VERSIONS[pkgName];
    assert.ok(md.includes(`${pkgName}@${version}`), `attribution should cite ${pkgName}@${version}`);
    const info = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'node_modules', pkgName, 'info.json'), 'utf8')
    );
    assert.ok(md.includes(info.license.title) || md.includes(info.license.spdx), `attribution should cite ${source} license`);
    assert.ok(md.includes(info.license.url), `attribution should link ${source} license`);
    if (info.author?.name) assert.ok(md.includes(info.author.name), `attribution should credit ${info.author.name}`);
    assert.ok(md.includes(String(counts[source])), `attribution should mention count for ${source}`);
  }
  for (const item of [...ASSET_MANIFEST.ui, ...ASSET_MANIFEST.emblems, ...ASSET_MANIFEST.illustrations]) {
    assert.ok(md.includes(`\`${item.file}\``), `attribution should list ${item.file}`);
    assert.ok(md.includes(`\`${item.id}\``), `attribution should name ${item.id}`);
    assert.ok(md.includes(`\`${item.sourceIcon}\``), `attribution should record upstream icon ${item.sourceIcon}`);
  }
  // Related DiceBear credits are also referenced in attribution.
  for (const credit of CREDITS.filter((entry) => entry.id.startsWith('dicebear-'))) {
    assert.ok(md.includes(`${credit.packageName}@${credit.packageVersion}`), `attribution should reference ${credit.packageName}`);
    assert.ok(md.includes(credit.license), `attribution should reference ${credit.license}`);
  }
});

test('js/credits.js exports structured, linked credits', () => {
  assert.ok(Array.isArray(CREDITS));
  assert.equal(CREDIT_SOURCES, CREDITS);
  assert.deepEqual(
    CREDITS.map((entry) => entry.id).sort(),
    [...EXPECTED_CREDIT_IDS].sort()
  );
  const manifestBySource = {
    lucide: ASSET_MANIFEST.ui,
    'game-icons': ASSET_MANIFEST.emblems,
    'fluent-emoji': ASSET_MANIFEST.illustrations
  };
  for (const credit of CREDITS) {
    assert.ok(credit.name, `${credit.id} name`);
    assert.ok(credit.author, `${credit.id} author`);
    assert.ok(credit.license, `${credit.id} license`);
    assert.match(credit.licenseUrl, /^https?:\/\//, `${credit.id} license URL`);
    assert.ok(credit.packageName, `${credit.id} package name`);
    assert.ok(credit.packageVersion, `${credit.id} package version`);
    assert.ok(credit.homepage || credit.sourceUrl, `${credit.id} link`);
    assert.ok(credit.usage, `${credit.id} usage`);
    assert.ok(credit.notices, `${credit.id} notices`);
    assert.ok(credit.modifications, `${credit.id} modifications`);
    assert.ok(Array.isArray(credit.links) && credit.links.length > 0, `${credit.id} links`);
    for (const link of credit.links) {
      assert.ok(link.label, `${credit.id} link label`);
      assert.match(link.url, /^https?:\/\//, `${credit.id} link URL`);
    }
    assert.ok(Array.isArray(credit.assets), `${credit.id} assets`);
    assert.equal(credit.assetCount, credit.assets.length, `${credit.id} assetCount`);
    if (manifestBySource[credit.id]) {
      assert.deepEqual(
        credit.assets,
        manifestBySource[credit.id].map((item) => item.id),
        `${credit.id} asset list should match manifest`
      );
    }
  }
  assert.ok(Array.isArray(LICENSES) && LICENSES.length >= 4, 'LICENSES summary should list licenses');
  const licenseIds = new Set(LICENSES.map((entry) => entry.id));
  for (const credit of CREDITS) {
    assert.ok(licenseIds.has(credit.license), `LICENSES should include ${credit.license}`);
  }
  for (const license of LICENSES) {
    assert.match(license.url, /^https?:\/\//, `${license.id} license URL`);
    assert.ok(Array.isArray(license.sources) && license.sources.length > 0, `${license.id} sources`);
  }
  // Avatar asset licenses must be reachable from Settings -> Credits.
  const dicebearStyles = CREDITS.find((entry) => entry.id === 'dicebear-styles');
  assert.match(dicebearStyles.license, /CC0/i);
  assert.deepEqual(dicebearStyles.assets, ['voxel-art', 'voxel-bot']);
});

test('existing icon markup API remains compatible', () => {
  const iconsSource = read('js/icons.js');
  assert.match(iconsSource, /export function icon\(name\)/);
  assert.match(iconsSource, /return ICONS\[name\] \|\| '';/);
  // Spot-check preserved names render non-trivially (not the empty fallback).
  for (const name of ['gem', 'fullscreenExit', 'chevronDown', 'more', 'copy']) {
    assert.ok(icon(name).includes('<path') || icon(name).includes('<circle'));
  }
});
