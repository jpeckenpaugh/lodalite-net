import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES, GAME_IDS } from '../shared/protocol.js';
import { getOpponents } from '../shared/opponents.js';
import {
  GAME_CATALOG,
  GAME_CATALOG_LIST,
  GAME_FILTERS,
  CATALOG_FAMILIES,
  getCatalogEntry,
  findCatalogGames,
  filterCatalogGames,
  capabilityLabels,
  capabilityDetails
} from '../shared/catalog.js';
import {
  GUIDES,
  GUIDE_LIST,
  GUIDE_ERRORS,
  MISSING_GAME_IDS,
  IS_COMPLETE,
  getGuide,
  hasGuide
} from '../shared/guides/index.js';
import { openRules, rulesBodyHtml, rulesTitle } from '../js/rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const siblingGuidesDir = path.resolve(repoRoot, '..', 'idx-getops-net', 'experiences', 'lodalite-guides');
const guideFiles = ['classic.js', 'strategy.js', 'cards.js', 'word-solo.js'];

test('catalog covers every protocol game with stable metadata', () => {
  assert.equal(GAME_IDS.length, 38);
  assert.equal(GAME_CATALOG_LIST.length, 38);
  assert.deepEqual(Object.keys(GAME_CATALOG), GAME_IDS);
  assert.deepEqual(
    GAME_CATALOG_LIST.map((entry) => entry.id),
    GAME_IDS
  );
  for (const id of GAME_IDS) {
    const game = GAMES[id];
    const entry = getCatalogEntry(id);
    assert.ok(entry, `missing catalog entry for ${id}`);
    assert.equal(entry.id, id);
    assert.equal(entry.name, game.name);
    assert.equal(entry.title, game.name);
    assert.equal(entry.tagline, game.tagline);
    assert.equal(entry.seats, game.seats);
    assert.ok(Number.isInteger(entry.seats) && entry.seats >= 1);
    assert.ok(CATALOG_FAMILIES.includes(entry.family), `invalid family for ${id}: ${entry.family}`);
    assert.ok(entry.artworkSource === 'gameArt');
    assert.equal(entry.artwork.source, 'gameArt');
    assert.equal(entry.artwork.gameId, id);
    assert.match(entry.rulesLink, /shared\/guides\/index\.js#/);
    assert.equal(entry.rules.available, true);
    assert.match(entry.accent, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(getCatalogEntry('not-a-game'), null);
});

test('catalog aliases are non-empty, normalized, unique, and findable', () => {
  const globalAliases = new Map();
  for (const entry of GAME_CATALOG_LIST) {
    assert.ok(entry.aliases.length > 0, `${entry.id} needs aliases`);
    const seen = new Set();
    for (const alias of entry.aliases) {
      assert.equal(typeof alias, 'string');
      assert.ok(alias.trim().length > 0, `${entry.id} has an empty alias`);
      assert.equal(alias, alias.toLowerCase(), `${entry.id} alias should be lowercase: ${alias}`);
      assert.ok(!seen.has(alias), `${entry.id} repeats alias ${alias}`);
      seen.add(alias);
      assert.ok(!globalAliases.has(alias), `alias "${alias}" is shared by ${globalAliases.get(alias)} and ${entry.id}`);
      globalAliases.set(alias, entry.id);
    }
  }

  const expectedAliases = {
    xiangqi: ['chinese chess', 'chinese chess'],
    siziqi: ['four in a row', 'connect four'],
    reversi: ['othello'],
    yacht: ['yahtzee'],
    'word-duel': ['scrabble'],
    'word-hunt': ['boggle']
  };
  for (const [id, aliases] of Object.entries(expectedAliases)) {
    const entry = getCatalogEntry(id);
    for (const alias of aliases) {
      assert.ok(entry.aliases.includes(alias), `${id} should include alias ${alias}`);
      assert.ok(
        findCatalogGames(alias).some((match) => match.id === id),
        `searching "${alias}" should find ${id}`
      );
    }
  }
});

test('catalog families and filters are valid and filterable', () => {
  const transferFamilies = GAME_FILTERS.filter((f) => f.id !== 'all' && f.id !== 'favorites').map((f) => f.id);
  assert.deepEqual(transferFamilies, [...CATALOG_FAMILIES]);
  assert.deepEqual(
    GAME_FILTERS.map((f) => f.id),
    ['all', 'favorites', 'board', 'cards', 'puzzles', 'dice', 'words']
  );
  for (const family of CATALOG_FAMILIES) {
    const entries = GAME_CATALOG_LIST.filter((entry) => entry.family === family);
    assert.ok(entries.length > 0, `family ${family} should not be empty`);
    for (const entry of entries) {
      assert.ok(filterCatalogGames({ filter: family }).some((match) => match.id === entry.id));
      assert.ok(!filterCatalogGames({ query: '', filter: family }).some((match) => match.family !== family));
    }
  }
  assert.equal(filterCatalogGames({ filter: 'all' }).length, 38);
  assert.deepEqual(
    filterCatalogGames({ filter: 'favorites', favorites: ['chess', 'euchre', 'not-a-game'] }).map((e) => e.id),
    ['chess', 'euchre']
  );
  assert.deepEqual(filterCatalogGames({ query: 'boggle', filter: 'words' }).map((e) => e.id), ['word-hunt']);
  assert.equal(filterCatalogGames({ query: 'boggle', filter: 'board' }).length, 0);
});

test('catalog modes distinguish AI seats from joinable human seats', () => {
  for (const entry of GAME_CATALOG_LIST) {
    const game = GAMES[entry.id];
    const opponents = getOpponents(entry.id);
    const hasAi = opponents.length > 0;
    const singlePlayer = game.singlePlayer === true;
    const expectedOnline = entry.seats > 1 && !singlePlayer;
    const expectedSolo = singlePlayer ? !hasAi : game.solo === true;
    assert.equal(entry.singlePlayer, singlePlayer, `${entry.id} singlePlayer`);
    assert.equal(entry.localAi, hasAi, `${entry.id} localAi should match opponent roster`);
    assert.equal(entry.modes.ai, hasAi, `${entry.id} AI mode`);
    assert.equal(entry.modes.online, expectedOnline, `${entry.id} online mode`);
    assert.equal(entry.modes.solo, expectedSolo, `${entry.id} solo mode`);
    assert.equal(entry.modes.watch, true, `${entry.id} watch mode`);
    for (const value of Object.values(entry.modes)) assert.equal(typeof value, 'boolean');
    assert.equal(entry.joinableSeats, expectedOnline ? entry.seats : 0, `${entry.id} joinable seats`);
    assert.equal(entry.humanSeats, expectedOnline ? entry.seats : 1, `${entry.id} human seats`);
    assert.equal(entry.aiSeats, hasAi ? Math.max(0, entry.seats - 1) : 0, `${entry.id} AI seats`);
  }

  const hearts = getCatalogEntry('hearts');
  assert.equal(hearts.seats, 4);
  assert.equal(hearts.modes.ai, true);
  assert.equal(hearts.modes.online, false);
  assert.equal(hearts.joinableSeats, 0);
  assert.equal(hearts.aiSeats, 3);

  const euchre = getCatalogEntry('euchre');
  assert.equal(euchre.modes.ai, true);
  assert.equal(euchre.modes.online, true);
  assert.equal(euchre.joinableSeats, 4);
  assert.equal(euchre.aiSeats, 3);

  assert.equal(getCatalogEntry('gem-miner').modes.solo, true);
  assert.equal(getCatalogEntry('gem-miner').modes.ai, true);
  assert.equal(getCatalogEntry('gem-miner').modes.online, true);

  for (const soloId of ['solitaire', 'mastermind', 'mahjong-solitaire', 'peg-solitaire', 'sudoku']) {
    const entry = getCatalogEntry(soloId);
    assert.equal(entry.modes.solo, true, `${soloId} solo`);
    assert.equal(entry.modes.ai, false, `${soloId} no AI`);
    assert.equal(entry.modes.online, false, `${soloId} no online`);
    assert.equal(entry.joinableSeats, 0, `${soloId} no joinable seats`);
  }
});

test('capability labels include accessible descriptions', () => {
  const checkers = getCatalogEntry('checkers');
  assert.deepEqual(capabilityLabels(checkers), ['AI', 'Online', 'Watch']);
  const details = capabilityDetails(checkers);
  assert.deepEqual(details.map((d) => d.label), ['AI', 'Online', 'Watch']);
  for (const detail of details) {
    assert.match(detail.ariaLabel, /^Checkers:/);
    assert.ok(detail.ariaLabel.length > detail.label.length);
  }
  const gem = getCatalogEntry('gem-miner');
  assert.deepEqual(capabilityLabels(gem), ['Solo', 'AI', 'Online', 'Watch']);
  assert.deepEqual(capabilityDetails(null), []);
});

test('shared guide data covers all 38 games and stays in sync with idx repo', () => {
  assert.equal(IS_COMPLETE, true);
  assert.deepEqual(GUIDE_ERRORS, []);
  assert.deepEqual(MISSING_GAME_IDS, []);
  assert.equal(GUIDE_LIST.length, 38);
  assert.deepEqual(Object.keys(GUIDES).sort(), [...GAME_IDS].sort());
  for (const id of GAME_IDS) {
    const guide = getGuide(id);
    assert.ok(hasGuide(id), `missing guide for ${id}`);
    assert.equal(guide.id, id);
    const normalizeName = (value) => String(value).replace(/[’']/g, "'");
    assert.equal(normalizeName(guide.name), normalizeName(GAMES[id].name));
    assert.ok(typeof guide.summary === 'string' && guide.summary.length > 20);
    assert.ok(Array.isArray(guide.rules) && guide.rules.length >= 4, `${id} rules`);
    assert.ok(Array.isArray(guide.controls) && guide.controls.length >= 3, `${id} controls`);
    assert.ok(Array.isArray(guide.advice) && guide.advice.length >= 3, `${id} advice`);
    assert.equal(getCatalogEntry(id).rules.available, true);
  }
  assert.equal(getGuide('not-a-game'), null);
  assert.equal(hasGuide('not-a-game'), false);

  if (existsSync(siblingGuidesDir)) {
    for (const file of guideFiles) {
      const localPath = path.join(repoRoot, 'shared', 'guides', file);
      const siblingPath = path.join(siblingGuidesDir, file);
      assert.ok(existsSync(localPath), `missing local guide file ${file}`);
      if (existsSync(siblingPath)) {
        assert.equal(
          readFileSync(localPath, 'utf8'),
          readFileSync(siblingPath, 'utf8'),
          `${file} is out of sync with the sibling idx repo`
        );
      }
    }
  }
});

test('rules modal renders Rules, Controls, and Advice with safe fallback', () => {
  const calls = [];
  const fakeCtx = {
    ui: {
      openModal(options) {
        calls.push(options);
        return {
          panel: { dataset: {} },
          body: { dataset: {} },
          close() {},
          isOpen: () => true
        };
      }
    }
  };

  const modal = openRules(fakeCtx, 'xiangqi');
  assert.ok(modal);
  assert.equal(calls.length, 1);
  const options = calls[0];
  assert.match(options.title, /Xiangqi/);
  assert.match(options.title, /Rules/);
  assert.equal(options.className, 'rules-modal');
  assert.equal(options.ariaLabel, options.title);
  assert.match(options.body, /data-rules-section="rules"/);
  assert.match(options.body, /data-rules-section="controls"/);
  assert.match(options.body, /data-rules-section="advice"/);
  assert.match(options.body, />Rules</);
  assert.match(options.body, />Controls</);
  assert.match(options.body, />Advice</);
  assert.match(options.body, /Chinese chess|generals|cannon/i);
  assert.ok(getGuide('xiangqi').rules[0].slice(0, 20).length > 0);
  assert.ok(options.body.includes(getGuide('xiangqi').rules[0].slice(0, 18)));

  const title = rulesTitle('euchre');
  assert.match(title, /Euchre — Rules/);
  const body = rulesBodyHtml('euchre');
  assert.match(body, /data-rules-game="euchre"/);
  assert.match(body, /class="rules-list"/);

  const missing = openRules(fakeCtx, 'not-a-game');
  assert.ok(missing);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body, /rules-fallback/);
  assert.match(calls[1].body, /aren’t available yet/);
  assert.match(calls[1].title, /Rules/);
  assert.ok(rulesBodyHtml('not-a-game').includes('rules-fallback'));

  assert.doesNotThrow(() => openRules({}, 'checkers'));
});
