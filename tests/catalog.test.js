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
import { GAME_ART, gameArt, miniBoardSvg } from '../js/art.js';
import {
  FRIENDS_STORAGE_KEY,
  loadFriends,
  loadFriendsMap,
  addFriend,
  removeFriend,
  toggleFriend,
  isFriend,
  sanitizePlayer,
  sanitizeTable,
  sortPlayers,
  buildSocialModel,
  socialPanelHtml
} from '../js/social.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear()
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const siblingGuidesDir = path.resolve(repoRoot, '..', 'idx-getops-net', 'experiences', 'lodalite-guides');
const guideFiles = [
  'classic.js',
  'strategy.js',
  'cards.js',
  'word-solo.js',
  'expansion.js',
  'expansion-hex.js',
  'expansion-onitama.js',
  'expansion-abalone.js',
  'expansion-blokus.js',
  'expansion-tsuro.js',
  'expansion-love-letter.js',
  'expansion-skull.js',
  'expansion-farkle.js',
  'expansion-freecell.js',
  'expansion-2048.js',
  'expansion-kenken.js',
  'expansion-spelling-bee.js'
];

test('catalog covers every protocol game with stable metadata', () => {
  assert.equal(GAME_IDS.length, 50);
  assert.equal(GAME_CATALOG_LIST.length, 50);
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
  assert.equal(filterCatalogGames({ filter: 'all' }).length, 50);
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

test('shared guide data covers all 50 games and stays in sync with idx repo', () => {
  assert.equal(IS_COMPLETE, true);
  assert.deepEqual(GUIDE_ERRORS, []);
  assert.deepEqual(MISSING_GAME_IDS, []);
  assert.equal(GUIDE_LIST.length, 50);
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

test('all 50 gameArt and miniBoardSvg outputs are unique and non-empty', () => {
  assert.equal(GAME_IDS.length, 50);
  const art = GAME_IDS.map((id) => gameArt(id));
  const mini = GAME_IDS.map((id) => miniBoardSvg(id));
  assert.equal(art.length, 50);
  assert.equal(mini.length, 50);
  assert.equal(new Set(art).size, 50, 'gameArt outputs should be unique per game');
  assert.equal(new Set(mini).size, 50, 'miniBoardSvg outputs should be unique per game');
  for (const id of GAME_IDS) {
    assert.match(gameArt(id), /<svg[\s>]/, `gameArt(${id}) should be SVG`);
    assert.match(miniBoardSvg(id), /<svg[\s>]/, `miniBoardSvg(${id}) should be SVG`);
    assert.ok(gameArt(id).length > 200, `gameArt(${id}) should not be a tiny fallback`);
    assert.ok(miniBoardSvg(id).length > 80, `miniBoardSvg(${id}) should not be empty`);
  }
  assert.ok(Object.keys(GAME_ART).length >= 50);
});

test('social friends persist by playerId with snapshots and validation', () => {
  const prev = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  try {
    assert.deepEqual(loadFriends(), []);
    const recipe = { v: 1, style: 'voxel-art', seed: 'alice-seed', look: { top: 'cap' } };
    const alice = { playerId: 'player-alice', nickname: 'Alice', avatarRecipe: recipe, status: 'available' };
    const added = addFriend(alice);
    assert.ok(added);
    assert.equal(added.playerId, 'player-alice');
    assert.equal(added.nickname, 'Alice');
    assert.equal(added.avatarRecipe.seed, 'alice-seed');
    assert.equal(isFriend('player-alice'), true);
    assert.deepEqual(loadFriends().map((f) => f.playerId), ['player-alice']);
    const stored = JSON.parse(globalThis.localStorage.getItem(FRIENDS_STORAGE_KEY));
    assert.equal(stored['player-alice'].nickname, 'Alice');
    assert.equal(stored['player-alice'].avatarRecipe.style, 'voxel-art');

    // Re-adding keeps the original friend snapshot updated, and toggle removes.
    assert.equal(toggleFriend({ ...alice, nickname: 'Alice Updated' }), false);
    assert.equal(isFriend('player-alice'), false);
    assert.equal(removeFriend('player-alice'), false);
    assert.equal(toggleFriend(alice), true);
    assert.equal(isFriend('player-alice'), true);
    assert.equal(removeFriend('player-alice'), true);

    // Invalid ids are rejected; invalid recipes are dropped rather than throwing.
    assert.equal(addFriend({ playerId: '', nickname: 'Nobody' }), null);
    assert.equal(addFriend(null), null);
    const badRecipe = addFriend({ playerId: 'player-bad', nickname: 'Bad Recipe', avatarRecipe: { style: 'nope' } });
    assert.ok(badRecipe);
    assert.equal(badRecipe.avatarRecipe, null);

    globalThis.localStorage.setItem(FRIENDS_STORAGE_KEY, '{not-json');
    assert.deepEqual(loadFriends(), []);
    globalThis.localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify({ broken: { nickname: '' }, 'player-ok': { nickname: 'Ok', avatarRecipe: recipe } }));
    assert.equal(loadFriendsMap()['player-ok'].nickname, 'Ok');
    assert.equal(loadFriendsMap().broken, undefined);
  } finally {
    globalThis.localStorage = prev;
  }
});

test('social model sorts players/friends and sanitizes public table rows only', () => {
  assert.equal(sanitizePlayer({ playerId: '', nickname: 'X' }), null);
  assert.equal(sanitizePlayer({ playerId: 'p', nickname: 'N', status: 'weird', game: 'invalid-game' }).game, null);
  assert.equal(sanitizeTable({ game: 'invalid-game', tableId: 't1' }), null);
  assert.equal(sanitizeTable({ game: 'checkers', tableId: '' }), null);
  const sanitizedTable = sanitizeTable({
    game: 'checkers',
    tableId: 'checkers-1',
    number: 1,
    hostName: 'Host',
    hostPlayerId: 'p-host',
    status: 'waiting',
    open: 1,
    occupied: 1,
    reserved: 0,
    seats: [
      { sessionId: 'secret-session', nickname: 'Host', avatarRecipe: { v: 1, style: 'voxel-art', seed: 'host' }, isAI: false },
      null
    ],
    gameState: { secret: true },
    spectatorCount: 2,
    singlePlayer: false
  });
  assert.equal(sanitizedTable.open, 1);
  assert.equal(sanitizedTable.seats[0].nickname, 'Host');
  assert.equal('sessionId' in sanitizedTable.seats[0], false);
  assert.equal('gameState' in sanitizedTable, false);
  assert.equal(JSON.stringify(sanitizedTable).includes('secret'), false);

  const players = [
    { playerId: 'p-zoe', nickname: 'Zoe', status: 'watching', game: 'chess', tableId: 'chess-1' },
    { playerId: 'p-self', nickname: 'Me', status: 'playing', game: 'checkers', tableId: 'checkers-1' },
    { playerId: 'p-bob', nickname: 'Bob', status: 'available' },
    { playerId: 'p-ann', nickname: 'Ann', status: 'available', game: 'euchre' }
  ];
  const sorted = sortPlayers(players, 'p-self');
  assert.deepEqual(sorted.map((p) => p.playerId), ['p-self', 'p-ann', 'p-bob', 'p-zoe']);

  const tables = [
    { game: 'chess', tableId: 'chess-1', status: 'finished', open: 0, hostName: 'Zoe', seats: [null, null] },
    {
      game: 'checkers',
      tableId: 'checkers-1',
      number: 1,
      status: 'waiting',
      open: 1,
      occupied: 1,
      hostName: 'Me',
      seats: [
        { nickname: 'Me', isAI: false },
        { nickname: 'Tock', isAI: true, opponentId: 'tic-tac-toe-regular', difficulty: 'regular' }
      ],
      spectatorCount: 1
    }
  ];
  const model = buildSocialModel({
    players,
    tables,
    friends: [
      { playerId: 'p-bob', nickname: 'Bob Old', avatarRecipe: { v: 1, style: 'voxel-art', seed: 'bob' }, addedAt: 1 },
      { playerId: 'p-offline', nickname: 'Offline Friend', avatarRecipe: null, addedAt: 2 }
    ],
    self: { playerId: 'p-self', nickname: 'Me', avatarRecipe: { v: 1, style: 'voxel-art', seed: 'me' } }
  });
  assert.equal(model.selfId, 'p-self');
  assert.equal(model.counts.players, 4);
  assert.equal(model.counts.tables, 2);
  assert.equal(model.counts.friendsOnline, 1);
  assert.equal(model.counts.friendsTotal, 2);
  assert.deepEqual(model.friends.map((f) => `${f.playerId}:${f.online ? f.status : 'offline'}`), [
    'p-bob:available',
    'p-offline:offline'
  ]);
  assert.equal(model.friends[1].nickname, 'Offline Friend');
  assert.equal(model.tables[0].tableId, 'checkers-1');
  assert.equal(model.tables[0].seats[1].isAI, true);

  const friendHtml = socialPanelHtml(model, { tab: 'friends', self: { playerId: 'p-self' }, selfId: 'p-self' });
  assert.match(friendHtml, /data-social-count="players"/);
  assert.match(friendHtml, /data-social-tab="players"/);
  assert.match(friendHtml, /data-social-tab="friends"/);
  assert.match(friendHtml, /data-social-tab="tables"/);
  assert.match(friendHtml, /Offline/);
  assert.match(friendHtml, /data-friend-toggle="p-bob"/);
  assert.match(friendHtml, /aria-pressed="true"/);
  assert.match(friendHtml, /Bob/);
  assert.match(friendHtml, /Offline Friend/);

  const tablesHtml = socialPanelHtml(model, { tab: 'tables', selfId: 'p-self' });
  assert.match(tablesHtml, /data-social-list="tables"/);
  assert.match(tablesHtml, /data-social-watch="checkers-1"/);
  assert.match(tablesHtml, /mode=watch/);
  assert.match(tablesHtml, /data-social-join="checkers-1"/);
  assert.match(tablesHtml, /mode=join/);
  assert.match(tablesHtml, /1 open seat/);
  assert.match(tablesHtml, /1 watching/);
  assert.match(tablesHtml, /AI/);
  assert.match(tablesHtml, /Tock/);
  assert.equal(tablesHtml.includes('secret-session'), false);
});

test('social online browsing status sorts sensibly, shows cleanly, and counts as a friend online', () => {
  const players = [
    { playerId: 'p-self', nickname: 'Me', status: 'online', game: null, tableId: null },
    { playerId: 'p-bob', nickname: 'Bob', status: 'playing', game: 'checkers', tableId: 'checkers-1' },
    { playerId: 'p-ann', nickname: 'Ann', status: 'available' },
    { playerId: 'p-dan', nickname: 'Dan', status: 'online', game: null, tableId: null },
    { playerId: 'p-zoe', nickname: 'Zoe', status: 'watching', game: 'chess', tableId: 'chess-1' }
  ];
  assert.equal(sanitizePlayer(players[3]).status, 'online');
  const model = buildSocialModel({
    players,
    tables: [],
    friends: [{ playerId: 'p-dan', nickname: 'Dan', avatarRecipe: null, addedAt: 1 }],
    self: { playerId: 'p-self', nickname: 'Me' }
  });
  assert.deepEqual(model.players.map((p) => p.playerId), [
    'p-self',
    'p-ann',
    'p-dan',
    'p-bob',
    'p-zoe'
  ]);
  assert.equal(model.players[2].status, 'online');
  assert.equal(model.players[2].game, null);
  assert.equal(model.players[2].tableId, null);
  assert.equal(model.counts.friendsOnline, 1);
  assert.equal(model.friends[0].online, true);
  assert.equal(model.friends[0].status, 'online');

  const playersHtml = socialPanelHtml(model, { tab: 'players', selfId: 'p-self' });
  assert.match(playersHtml, /Online · Browsing games/);
  assert.match(playersHtml, /data-player-id="p-dan" data-status="online"/);
  assert.equal(playersHtml.includes('data-player-link="p-dan"'), false);
  const friendsHtml = socialPanelHtml(model, { tab: 'friends', selfId: 'p-self' });
  assert.match(friendsHtml, /Online · Browsing games/);
  assert.match(friendsHtml, /data-online="true"/);
  assert.equal(friendsHtml.includes('data-player-link="p-dan"'), false);
});
