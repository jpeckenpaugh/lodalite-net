// Shared Web Audio synthesized sound effects (no external files, no network).
// Every call is safe in Node / browsers without AudioContext and never throws
// into gameplay.
import { getSettings, setSetting } from './settings.js';

export const SOUND_CHANGE_EVENT = 'lodalite:sound-change';

const SOUND_NAMES = [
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

let audioCtx = null;
const installedRoots = new WeakMap();

function getAudioContextConstructor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function getContext() {
  if (audioCtx && audioCtx.state === 'closed') audioCtx = null;
  if (audioCtx) return audioCtx;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
    return audioCtx;
  } catch {
    audioCtx = null;
    return null;
  }
}

function safeResume(ctx) {
  if (!ctx || ctx.state === 'running' || typeof ctx.resume !== 'function') return;
  try {
    const result = ctx.resume();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    // ignore resume failures (autoplay policy etc.)
  }
}

function tone(ctx, { freq = 440, endFreq = null, duration = 0.08, type = 'sine', gain = 0.08, delay = 0 }) {
  const now = ctx.currentTime || 0;
  const start = now + delay;
  const end = start + duration;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  if (!osc || !amp) return;
  osc.type = type;
  try {
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq !== freq && typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), end);
    }
  } catch {
    // ignore
  }
  try {
    const peak = Math.max(0.0001, gain);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.015, duration / 3));
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
  } catch {
    // ignore
  }
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

const SYNTHS = {
  click(ctx) {
    tone(ctx, { freq: 880, endFreq: 660, duration: 0.045, type: 'triangle', gain: 0.035 });
  },
  toggle(ctx) {
    tone(ctx, { freq: 660, endFreq: 880, duration: 0.07, type: 'sine', gain: 0.045 });
  },
  select(ctx) {
    tone(ctx, { freq: 620, endFreq: 760, duration: 0.06, type: 'sine', gain: 0.045 });
  },
  deselect(ctx) {
    tone(ctx, { freq: 520, endFreq: 380, duration: 0.055, type: 'sine', gain: 0.035 });
  },
  invalid(ctx) {
    tone(ctx, { freq: 190, endFreq: 150, duration: 0.11, type: 'sawtooth', gain: 0.028 });
  },
  move(ctx, options = {}) {
    const step = Number.isFinite(options.step) ? Math.max(0, Math.min(4, options.step)) : 0;
    const base = 480 + step * 35;
    tone(ctx, { freq: base, endFreq: base + 110, duration: 0.075, type: 'triangle', gain: 0.045 });
  },
  jump(ctx, options = {}) {
    const index = Number.isFinite(options.index) ? Math.max(0, Math.min(8, options.index)) : 0;
    const base = 680 + index * 45;
    tone(ctx, { freq: base, endFreq: base + 180, duration: 0.085, type: 'sine', gain: 0.05 });
  },
  land(ctx) {
    tone(ctx, { freq: 360, endFreq: 250, duration: 0.1, type: 'triangle', gain: 0.05 });
  },
  win(ctx) {
    tone(ctx, { freq: 523.25, duration: 0.12, type: 'triangle', gain: 0.055, delay: 0 });
    tone(ctx, { freq: 659.25, duration: 0.12, type: 'triangle', gain: 0.055, delay: 0.1 });
    tone(ctx, { freq: 783.99, duration: 0.2, type: 'triangle', gain: 0.06, delay: 0.2 });
  },
  lose(ctx) {
    tone(ctx, { freq: 392, duration: 0.14, type: 'sine', gain: 0.045, delay: 0 });
    tone(ctx, { freq: 329.63, duration: 0.14, type: 'sine', gain: 0.045, delay: 0.12 });
    tone(ctx, { freq: 261.63, duration: 0.22, type: 'sine', gain: 0.05, delay: 0.24 });
  },
  notify(ctx) {
    tone(ctx, { freq: 740, duration: 0.09, type: 'sine', gain: 0.05, delay: 0 });
    tone(ctx, { freq: 987.77, duration: 0.12, type: 'sine', gain: 0.045, delay: 0.09 });
  }
};

export function isSoundEnabled() {
  try {
    return getSettings().sound !== false;
  } catch {
    return true;
  }
}

function dispatchSoundChange(enabled) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    let event;
    if (typeof CustomEvent === 'function') {
      event = new CustomEvent(SOUND_CHANGE_EVENT, { detail: { enabled } });
    } else {
      event = { type: SOUND_CHANGE_EVENT, detail: { enabled } };
    }
    window.dispatchEvent(event);
  } catch {
    // ignore environments with partial event support
  }
}

export function setSoundEnabled(enabled) {
  const next = Boolean(enabled);
  try {
    setSetting('sound', next);
  } catch {
    // ignore storage failures
  }
  dispatchSoundChange(next);
  return next;
}

export function toggleSound() {
  return setSoundEnabled(!isSoundEnabled());
}

export function unlockAudio() {
  try {
    const ctx = getContext();
    if (!ctx) return false;
    safeResume(ctx);
    return true;
  } catch {
    return false;
  }
}

export function playSound(name, options = {}) {
  try {
    if (!isSoundEnabled()) return false;
    if (typeof name !== 'string' || !SOUND_NAMES.includes(name)) return false;
    const synth = SYNTHS[name];
    if (typeof synth !== 'function') return false;
    const ctx = getContext();
    if (!ctx) return false;
    safeResume(ctx);
    synth(ctx, options && typeof options === 'object' ? options : {});
    return true;
  } catch {
    return false;
  }
}

function controlFromEvent(target) {
  if (!target || typeof target.closest !== 'function') return null;
  if (target.closest('[data-silent]')) return null;
  const control = target.closest(
    'button, a[href], select, [role="button"], [role="switch"], summary'
  );
  if (!control) return null;
  if (control.disabled === true) return null;
  if (typeof control.getAttribute === 'function') {
    if (control.getAttribute('aria-disabled') === 'true') return null;
    if (control.getAttribute('disabled') !== null && control.getAttribute('disabled') !== undefined) {
      return null;
    }
  }
  if (typeof control.hasAttribute === 'function' && control.hasAttribute('disabled')) return null;
  return control;
}

export function initSoundEffects(options = {}) {
  const root =
    options && options.root
      ? options.root
      : typeof document !== 'undefined'
        ? document
        : null;
  if (!root || typeof root.addEventListener !== 'function') return () => {};

  const existing = installedRoots.get(root);
  if (existing) return existing;

  const onClick = (event) => {
    if (!event || (typeof event.button === 'number' && event.button > 0)) return;
    if (event.defaultPrevented) return;
    const control = controlFromEvent(event.target);
    if (!control) return;
    playSound('click');
  };

  const onGesture = () => {
    unlockAudio();
  };

  const opts = { passive: true };
  root.addEventListener('click', onClick, true);
  root.addEventListener('pointerdown', onGesture, { ...opts, capture: true });
  root.addEventListener('keydown', onGesture, { ...opts, capture: true });
  root.addEventListener('touchstart', onGesture, { ...opts, capture: true });

  const cleanup = () => {
    if (typeof root.removeEventListener === 'function') {
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('pointerdown', onGesture, { ...opts, capture: true });
      root.removeEventListener('keydown', onGesture, { ...opts, capture: true });
      root.removeEventListener('touchstart', onGesture, { ...opts, capture: true });
    }
    installedRoots.delete(root);
  };
  installedRoots.set(root, cleanup);
  return cleanup;
}
