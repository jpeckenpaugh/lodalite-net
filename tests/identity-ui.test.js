import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  avatarPortraitHtml,
  aiPortraitMeta,
  aiPortraitHtml,
  recipeForPerson,
  serializeAvatarForWire,
  portraitForPerson
} from '../js/avatar-ui.js';
import {
  getRecord,
  recordResult,
  formatRecord,
  clearRecords,
  resetRecordsForTests
} from '../js/records.js';
import { resetAvatarStateForTests } from '../js/avatar.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear()
  };
}

test('records store, format, and dedupe by match key', () => {
  const prev = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  resetRecordsForTests();
  try {
    assert.equal(formatRecord(getRecord('tic-tac-toe', 'tic-tac-toe-regular')), 'No games yet');
    recordResult('tic-tac-toe', 'tic-tac-toe-regular', 'win', { matchKey: 't1:r1' });
    recordResult('tic-tac-toe', 'tic-tac-toe-regular', 'win', { matchKey: 't1:r1' });
    recordResult('tic-tac-toe', 'tic-tac-toe-regular', 'loss', { matchKey: 't1:r2' });
    recordResult('tic-tac-toe', 'tic-tac-toe-regular', 'draw', { matchKey: 't1:r3' });
    const record = getRecord('tic-tac-toe', 'tic-tac-toe-regular');
    assert.deepEqual(
      { wins: record.wins, losses: record.losses, draws: record.draws, played: record.played },
      { wins: 1, losses: 1, draws: 1, played: 3 }
    );
    assert.equal(formatRecord(record), '1W–1L–1D');
    assert.equal(getRecord('checkers', 'checkers-easy').played, 0);

    // Persisted in localStorage and survives a reset of the module cache.
    const stored = JSON.parse(globalThis.localStorage.getItem('lodalite.records.v1'));
    assert.equal(stored.games['tic-tac-toe']['tic-tac-toe-regular'].wins, 1);
    clearRecords();
    assert.equal(getRecord('tic-tac-toe', 'tic-tac-toe-regular').played, 0);
  } finally {
    globalThis.localStorage = prev;
    resetRecordsForTests();
  }
});

test('person recipe resolution prefers local for self and server recipe for peers', () => {
  const prev = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  resetAvatarStateForTests();
  try {
    const local = { v: 1, style: 'voxel-art', seed: 'local-seed', look: { shirt: '#1c7ed6' } };
    globalThis.localStorage.setItem('lodalite.avatar.v1', JSON.stringify(local));
    const self = { sessionId: 's-self', nickname: 'Self', avatarRecipe: { v: 1, style: 'voxel-art', seed: 'stale' } };
    const selfRecipe = recipeForPerson(self, { gameId: 'checkers', self: { sessionId: 's-self', avatarRecipe: local } });
    assert.equal(selfRecipe.seed, 'local-seed');

    const peerRecipe = { v: 1, style: 'voxel-art', seed: 'peer-seed', look: { top: 'cap' } };
    const peer = { sessionId: 's-peer', nickname: 'Peer', avatarRecipe: JSON.stringify(peerRecipe) };
    const resolvedPeer = recipeForPerson(peer, { gameId: 'checkers', self: { sessionId: 's-self', avatarRecipe: local } });
    assert.equal(resolvedPeer.seed, 'peer-seed');
    assert.equal(resolvedPeer.look.top, 'cap');

    const invalidPeer = recipeForPerson(
      { sessionId: 's-bad', nickname: 'Legacy', avatarRecipe: { style: 'nope' } },
      { gameId: 'checkers', self: { sessionId: 's-self', avatarRecipe: local } }
    );
    assert.equal(invalidPeer, null);
    const fallbackHtml = portraitForPerson(
      { sessionId: 's-bad', nickname: 'Legacy Person' },
      { gameId: 'checkers', self: { sessionId: 's-self', avatarRecipe: local }, size: 32 }
    );
    assert.match(fallbackHtml, /data-avatar-fallback="true"/);
    assert.match(fallbackHtml, />LP</);
  } finally {
    globalThis.localStorage = prev;
    resetAvatarStateForTests();
  }
});

test('AI portraits use deterministic Voxel Bot recipes with difficulty accents', () => {
  const easy = aiPortraitMeta('checkers', { id: 'checkers-easy', difficulty: 'easy', name: 'Frogger' });
  const easyAgain = aiPortraitMeta('checkers', { id: 'checkers-easy', difficulty: 'easy', name: 'Frogger' });
  const pro = aiPortraitMeta('checkers', { id: 'checkers-pro', difficulty: 'pro', name: 'Monarch' });
  assert.deepEqual(easy.recipe, easyAgain.recipe);
  assert.equal(easy.recipe.style, 'voxel-bot');
  assert.equal(easy.accent, '#40c057');
  assert.equal(pro.accent, '#f59f00');
  assert.equal(aiPortraitMeta('checkers', { id: 'checkers-regular', difficulty: 'regular' }).accent, '#4c6ef5');
  assert.equal(easy.label, 'Easy');
  assert.ok(easy.playStyle.length > 10);

  const html = aiPortraitHtml('checkers', { id: 'checkers-regular', difficulty: 'regular', name: 'Hopper' });
  assert.match(html, /data-avatar-recipe=/);
  assert.match(html, /voxel-bot/);
  assert.match(html, /--ai-accent:#4c6ef5/);
  assert.equal(serializeAvatarForWire(easy.recipe), JSON.stringify(easy.recipe));
});

test('portrait markup carries a validated recipe for peers and no recipe for invalid input', () => {
  const recipe = { v: 1, style: 'voxel-art', seed: 'player-1', look: {} };
  const html = avatarPortraitHtml({ recipe, name: 'Player One', size: 48, className: 'avatar' });
  assert.match(html, /class="identity-portrait avatar identity-portrait--voxel-art"/);
  assert.match(html, /data-avatar-recipe=/);
  assert.match(html, /data-avatar-size="48"/);
  assert.match(html, /width:48px/);
  const invalid = avatarPortraitHtml({ recipe: { style: 'voxel-art', seed: '' }, name: 'Fallback Fan' });
  assert.match(invalid, /identity-portrait--fallback/);
  assert.match(invalid, />FF</);
});

test('identity UI wiring: avatar params, Rules actions, profile save/cancel, intent handling', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const lobby = read('js/views/lobby.js');
  const table = read('js/views/table.js');
  const euchre = read('js/views/euchre.js');
  const shell = read('js/shell.js');
  const app = read('js/app.js');

  assert.match(lobby, /connectLobby\(\{[\s\S]*?avatar:/);
  assert.match(table, /connectTable\(\{[\s\S]*?avatar:/);
  assert.match(euchre, /connectTable\(\{[\s\S]*?avatar:/);
  assert.match(lobby, /openRulesFor\(ctx, gameId\)/);
  assert.match(table, /openRulesFor\(ctx, gameId\)/);
  assert.match(euchre, /openRulesFor\(ctx, GAME\)/);
  assert.match(lobby, /intentHandled/);
  assert.match(lobby, /searchParams\.delete\('intent'\)/);
  assert.match(lobby, /getRecord\(gameId, opponent\.id\)/);
  assert.match(table, /recordResult\(gameId, opponentId, outcome/);
  assert.match(euchre, /recordResult\(GAME, opponentId, outcome/);
  assert.match(shell, /openProfileOverlay\(this\.ctx/);
  assert.match(shell, /CREDITS/);
  assert.match(shell, /data-edit-avatar/);
  assert.match(shell, /data-settings-edit-avatar/);
  assert.match(app, /AVATAR_CHANGE_EVENT/);
  assert.match(app, /shell\.setIdentity\(bootIdentity\.nickname, bootIdentity\.avatarRecipe\)/);
});
