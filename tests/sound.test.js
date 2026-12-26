import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear()
  };
}

const storage = memoryStorage();
globalThis.localStorage = storage;
if (typeof globalThis.window === 'undefined') globalThis.window = new EventTarget();

const settings = await import('../js/settings.js');
const sound = await import('../js/sound.js');

class FakeParam {
  constructor() {
    this.calls = [];
  }
  setValueAtTime(value, time) {
    this.calls.push(['set', value, time]);
  }
  exponentialRampToValueAtTime(value, time) {
    this.calls.push(['ramp', value, time]);
  }
}

class FakeNode {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.gain = new FakeParam();
    this.frequency = new FakeParam();
  }
  connect() {
    this.ctx.connections += 1;
    return this;
  }
  start(time) {
    this.ctx.starts.push([this.kind, time]);
  }
  stop(time) {
    this.ctx.stops.push([this.kind, time]);
  }
}

class FakeAudioContext {
  static instances = [];
  constructor() {
    this.state = 'suspended';
    this.currentTime = 1;
    this.destination = {};
    this.oscillators = 0;
    this.gains = 0;
    this.connections = 0;
    this.resumes = 0;
    this.starts = [];
    this.stops = [];
    FakeAudioContext.instances.push(this);
  }
  createOscillator() {
    this.oscillators += 1;
    return new FakeNode(this, 'osc');
  }
  createGain() {
    this.gains += 1;
    return new FakeNode(this, 'gain');
  }
  resume() {
    this.resumes += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}

function resetAudio(installed = true) {
  for (const ctx of FakeAudioContext.instances) ctx.state = 'closed';
  FakeAudioContext.instances.length = 0;
  if (installed) {
    globalThis.AudioContext = FakeAudioContext;
    globalThis.webkitAudioContext = FakeAudioContext;
  } else {
    globalThis.AudioContext = undefined;
    globalThis.webkitAudioContext = undefined;
  }
  sound.setSoundEnabled(true);
}

test('sound setting defaults to true, persists to localStorage, and survives a fresh load', async () => {
  storage.clear();
  const fresh = await import(`../js/settings.js?defaults=${Date.now()}`);
  assert.equal(fresh.getSettings().sound, true);
  assert.equal(fresh.getSettings().reduceMotion, false);

  settings.setSetting('sound', false);
  assert.equal(settings.getSettings().sound, false);
  assert.equal(JSON.parse(storage.getItem('lodalite.settings')).sound, false);
  const reloaded = await import(`../js/settings.js?reload=${Date.now()}`);
  assert.equal(reloaded.getSettings().sound, false);

  settings.setSetting('sound', true);
  assert.equal(settings.getSettings().sound, true);
  assert.equal(sound.isSoundEnabled(), true);
});

test('toggleSound flips state and dispatches SOUND_CHANGE_EVENT', () => {
  resetAudio(false);
  const events = [];
  const handler = (event) => events.push(event?.detail?.enabled ?? null);
  globalThis.window.addEventListener(sound.SOUND_CHANGE_EVENT, handler);
  try {
    sound.setSoundEnabled(true);
    const next = sound.toggleSound();
    assert.equal(next, false);
    assert.equal(sound.isSoundEnabled(), false);
    assert.equal(events.at(-1), false);
    const back = sound.toggleSound();
    assert.equal(back, true);
    assert.equal(events.at(-1), true);
  } finally {
    globalThis.window.removeEventListener(sound.SOUND_CHANGE_EVENT, handler);
    sound.setSoundEnabled(true);
  }
});

test('playSound is a graceful no-op without AudioContext', () => {
  resetAudio(false);
  assert.equal(sound.playSound('click'), false);
  assert.equal(sound.playSound('win'), false);
  assert.equal(sound.playSound('unknown'), false);
  assert.doesNotThrow(() => sound.unlockAudio());
});

test('muted sound makes no Web Audio calls, enabled sound does', () => {
  resetAudio(true);
  sound.setSoundEnabled(false);
  assert.equal(sound.playSound('click'), false);
  assert.equal(FakeAudioContext.instances.length, 0);

  sound.setSoundEnabled(true);
  assert.equal(sound.unlockAudio(), true);
  const ctx = FakeAudioContext.instances.at(-1);
  assert.ok(ctx.resumes >= 1);
  assert.equal(sound.playSound('click'), true);
  const afterOn = ctx.oscillators;
  assert.ok(afterOn > 0);

  sound.setSoundEnabled(false);
  assert.equal(sound.playSound('move'), false);
  assert.equal(ctx.oscillators, afterOn);
  assert.equal(FakeAudioContext.instances.length, 1);
});

test('every contract sound name maps to a synth function; unknown names are ignored', () => {
  resetAudio(true);
  sound.setSoundEnabled(true);
  const names = [
    'click',
    'select',
    'deselect',
    'invalid',
    'move',
    'jump',
    'land',
    'win',
    'lose',
    'notify',
    'toggle'
  ];
  for (const name of names) {
    const ctx = FakeAudioContext.instances.at(-1);
    const before = ctx ? ctx.oscillators + ctx.gains : 0;
    assert.equal(sound.playSound(name), true, `${name} should play`);
    const current = FakeAudioContext.instances.at(-1);
    const after = current.oscillators + current.gains;
    assert.ok(after > before, `${name} should create Web Audio nodes`);
  }
  const ctx = FakeAudioContext.instances.at(-1);
  const before = ctx.oscillators;
  assert.equal(sound.playSound('not-a-sound'), false);
  assert.equal(sound.playSound(''), false);
  assert.equal(ctx.oscillators, before);
  assert.equal(sound.playSound('jump', { step: 2, index: 3 }), true);
  assert.equal(sound.playSound('move', { step: 1 }), true);
});

class FakeElement {
  constructor({ tag = 'button', attrs = {}, disabled = false } = {}) {
    this.tag = tag;
    this.attrs = { ...attrs };
    this.disabled = disabled;
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  hasAttribute(name) {
    if (name === 'disabled') return this.disabled;
    return Object.prototype.hasOwnProperty.call(this.attrs, name);
  }
  closest(selector) {
    return selector.split(',').some((part) => this.matches(part.trim())) ? this : null;
  }
  matches(selector) {
    if (selector === '[data-silent]') return Object.prototype.hasOwnProperty.call(this.attrs, 'data-silent');
    if (selector === 'button') return this.tag === 'button';
    if (selector === 'a[href]') return this.tag === 'a' && Object.prototype.hasOwnProperty.call(this.attrs, 'href');
    if (selector === 'select') return this.tag === 'select';
    if (selector === '[role="button"]') return this.attrs.role === 'button';
    if (selector === '[role="switch"]') return this.attrs.role === 'switch';
    if (selector === 'summary') return this.tag === 'summary';
    return false;
  }
}

class FakeRoot {
  constructor() {
    this.handlers = new Map();
  }
  addEventListener(type, fn) {
    const list = this.handlers.get(type) || [];
    list.push(fn);
    this.handlers.set(type, list);
  }
  removeEventListener(type, fn) {
    const list = this.handlers.get(type) || [];
    this.handlers.set(type, list.filter((entry) => entry !== fn));
  }
  dispatch(type, event) {
    for (const fn of [...(this.handlers.get(type) || [])]) fn(event);
  }
  count(type) {
    return (this.handlers.get(type) || []).length;
  }
}

test('initSoundEffects is idempotent, plays on controls, and ignores disabled/silent controls', () => {
  resetAudio(true);
  sound.setSoundEnabled(true);
  const root = new FakeRoot();
  const cleanup = sound.initSoundEffects({ root });
  const cleanupAgain = sound.initSoundEffects({ root });
  assert.equal(cleanupAgain, cleanup);
  assert.equal(root.count('click'), 1);

  const ctx = FakeAudioContext.instances.at(-1);
  const click = (target) => root.dispatch('click', { button: 0, defaultPrevented: false, target });

  click(new FakeElement({ tag: 'button' }));
  const first = FakeAudioContext.instances.at(-1);
  assert.equal(first.oscillators, 1);

  const afterButton = first.oscillators;
  click(new FakeElement({ tag: 'button', disabled: true }));
  assert.equal(first.oscillators, afterButton);
  click(new FakeElement({ tag: 'button', attrs: { 'data-silent': '' } }));
  assert.equal(first.oscillators, afterButton);
  click(new FakeElement({ tag: 'button', attrs: { 'aria-disabled': 'true' } }));
  assert.equal(first.oscillators, afterButton);
  click(new FakeElement({ tag: 'div' }));
  assert.equal(first.oscillators, afterButton);

  click(new FakeElement({ tag: 'a', attrs: { href: '/lobby.html' } }));
  assert.equal(first.oscillators, afterButton + 1);
  click(new FakeElement({ tag: 'select' }));
  assert.equal(first.oscillators, afterButton + 2);

  const mutable = new FakeElement({ tag: 'button' });
  const before = first.oscillators;
  root.dispatch('click', { button: 0, defaultPrevented: true, target: mutable });
  assert.equal(first.oscillators, before);

  cleanup();
  assert.equal(root.count('click'), 0);
  click(new FakeElement({ tag: 'button' }));
  assert.equal(first.oscillators, before);
  assert.ok(ctx || FakeAudioContext.instances.length > 0);
});

test('source wiring: HUD button, settings switch, shell links, and view hooks (no double-fire)', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

  const shell = read('js/shell.js');
  const app = read('js/app.js');
  const table = read('js/views/table.js');
  const euchre = read('js/views/euchre.js');
  const css = read('css/sound.css');
  const settingsSrc = read('js/settings.js');

  assert.match(settingsSrc, /sound:\s*true/);
  assert.match(shell, /getElementById\('sound-btn'\)/);
  assert.match(shell, /toggleSound\(\)/);
  assert.match(shell, /Mute sound/);
  assert.match(shell, /Unmute sound/);
  assert.match(shell, /aria-pressed/);
  assert.match(shell, /SOUND_CHANGE_EVENT/);
  assert.match(shell, /data-settings-sound/);
  assert.match(shell, /setSoundEnabled\(next\)/);
  assert.match(app, /initSoundEffects\(\{ root: document \}\)/);
  assert.match(css, /\.sound-btn\.is-muted/);
  assert.match(css, /rotate\(-45deg\)/);

  assert.match(table, /import \{ playSound \} from '\.\.\/sound\.js'/);
  assert.match(table, /gameId !== 'chinese-checkers'/);
  assert.match(table, /function tableOutcome\(/);
  assert.match(table, /function maybePlayGameSounds\(/);
  assert.match(table, /if \(!soundBaselineSet\)/);
  assert.match(table, /finishedKey !== soundFinishedKey/);
  assert.match(table, /playSound\(tableOutcome\(state\)\)/);

  assert.match(euchre, /import \{ playSound \} from '\.\.\/sound\.js'/);
  assert.match(euchre, /function maybePlayGameSounds\(/);
  assert.match(euchre, /if \(!soundBaselineSet\)/);
  assert.match(euchre, /finishedKey !== soundFinishedKey/);
  assert.match(euchre, /sound = 'notify'|'notify'/);
  assert.match(euchre, /mySeat % 2/);

  for (const file of ['index.html', 'lobby.html', 'table.html']) {
    const html = read(file);
    assert.match(html, /id="sound-btn"[^>]*data-silent/);
    assert.match(html, /href="css\/sound\.css/);
    const soundIndex = html.indexOf('id="sound-btn"');
    const fullscreenIndex = html.indexOf('id="fullscreen-btn"');
    assert.ok(soundIndex > 0 && fullscreenIndex > soundIndex, `${file} sound before fullscreen`);
  }
});
