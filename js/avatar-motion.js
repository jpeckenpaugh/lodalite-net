// Pure motion helpers for Voxel Art (humans) and Voxel Bot (AI) portraits.
// No DOM or vendor dependencies: js/avatar.js combines these with the DiceBear
// renderer, and the identity UI can drive DOM portraits with the exported frame
// and class helpers while respecting reduced-motion preferences.

export const AVATAR_FRAMES = Object.freeze([
  'default',
  'blink',
  'stretch',
  'look-left',
  'look-right',
  'talk'
]);

export const AVATAR_MOTION_STATES = Object.freeze([
  'idle',
  'thinking',
  'joining',
  'win',
  'loss'
]);

export const AVATAR_MOTION_FRAMES = Object.freeze({
  idle: ['default', 'blink', 'stretch', 'look-left', 'look-right', 'talk'],
  thinking: ['default', 'blink', 'look-left', 'look-right'],
  joining: ['default', 'blink', 'stretch', 'look-left', 'look-right'],
  win: ['default', 'blink', 'stretch', 'look-left', 'look-right', 'talk'],
  loss: ['default', 'blink', 'look-left', 'look-right']
});

function evaluateCycleFrames(t, cycles) {
  const time = Number.isFinite(t) ? t : 0;
  const positive = ((time % 3600) + 3600) % 3600;
  for (const { period, min, max, frame } of cycles) {
    const cycle = (positive % period) / period;
    if (cycle >= min && cycle <= max) return frame;
  }
  return 'default';
}

const BASE_PROFILES = {
  'voxel-art': {
    family: 'voxel-art',
    frames: ['default', 'blink', 'stretch', 'look-left', 'look-right', 'talk'],
    getFrame(t) {
      return evaluateCycleFrames(t, [
        { period: 3.2, min: 0.88, max: 0.96, frame: 'blink' },
        { period: 4.5, min: 0.72, max: 0.86, frame: 'stretch' },
        { period: 6.0, min: 0.15, max: 0.30, frame: 'look-right' },
        { period: 6.0, min: 0.45, max: 0.58, frame: 'talk' },
        { period: 6.0, min: 0.70, max: 0.85, frame: 'look-left' }
      ]);
    }
  },
  'voxel-bot': {
    family: 'voxel-bot',
    frames: ['default', 'blink', 'stretch', 'look-left', 'look-right', 'talk'],
    getFrame(t) {
      return evaluateCycleFrames(t, [
        { period: 3.4, min: 0.88, max: 0.96, frame: 'blink' },
        { period: 4.5, min: 0.70, max: 0.86, frame: 'stretch' },
        { period: 5.8, min: 0.18, max: 0.34, frame: 'look-right' },
        { period: 5.8, min: 0.48, max: 0.62, frame: 'talk' },
        { period: 5.8, min: 0.72, max: 0.86, frame: 'look-left' }
      ]);
    }
  }
};

const STATE_FRAMES = {
  thinking: {
    'voxel-art': [
      { period: 4.8, min: 0.06, max: 0.20, frame: 'look-left' },
      { period: 4.8, min: 0.28, max: 0.42, frame: 'look-right' },
      { period: 4.8, min: 0.54, max: 0.62, frame: 'blink' },
      { period: 4.8, min: 0.70, max: 0.80, frame: 'look-left' }
    ],
    'voxel-bot': [
      { period: 4.8, min: 0.06, max: 0.20, frame: 'look-left' },
      { period: 4.8, min: 0.28, max: 0.42, frame: 'look-right' },
      { period: 4.8, min: 0.54, max: 0.62, frame: 'blink' },
      { period: 4.8, min: 0.70, max: 0.80, frame: 'look-left' }
    ]
  },
  joining: {
    'voxel-art': [
      { period: 2.8, min: 0.10, max: 0.24, frame: 'stretch' },
      { period: 2.8, min: 0.30, max: 0.42, frame: 'look-right' },
      { period: 2.8, min: 0.48, max: 0.60, frame: 'stretch' },
      { period: 2.8, min: 0.68, max: 0.80, frame: 'look-left' },
      { period: 2.8, min: 0.86, max: 0.94, frame: 'blink' }
    ],
    'voxel-bot': [
      { period: 2.8, min: 0.10, max: 0.24, frame: 'stretch' },
      { period: 2.8, min: 0.30, max: 0.42, frame: 'look-right' },
      { period: 2.8, min: 0.48, max: 0.60, frame: 'stretch' },
      { period: 2.8, min: 0.68, max: 0.80, frame: 'look-left' },
      { period: 2.8, min: 0.86, max: 0.94, frame: 'blink' }
    ]
  },
  win: {
    'voxel-art': [
      { period: 3.0, min: 0.08, max: 0.24, frame: 'stretch' },
      { period: 3.0, min: 0.26, max: 0.40, frame: 'talk' },
      { period: 3.0, min: 0.42, max: 0.58, frame: 'look-left' },
      { period: 3.0, min: 0.60, max: 0.76, frame: 'talk' },
      { period: 3.0, min: 0.78, max: 0.90, frame: 'stretch' }
    ],
    'voxel-bot': [
      { period: 3.0, min: 0.08, max: 0.24, frame: 'stretch' },
      { period: 3.0, min: 0.26, max: 0.40, frame: 'talk' },
      { period: 3.0, min: 0.42, max: 0.58, frame: 'look-left' },
      { period: 3.0, min: 0.60, max: 0.76, frame: 'talk' },
      { period: 3.0, min: 0.78, max: 0.90, frame: 'stretch' }
    ]
  },
  loss: {
    'voxel-art': [
      { period: 4.0, min: 0.16, max: 0.28, frame: 'look-left' },
      { period: 4.0, min: 0.38, max: 0.46, frame: 'blink' },
      { period: 4.0, min: 0.64, max: 0.74, frame: 'look-right' }
    ],
    'voxel-bot': [
      { period: 4.0, min: 0.16, max: 0.28, frame: 'look-left' },
      { period: 4.0, min: 0.38, max: 0.46, frame: 'blink' },
      { period: 4.0, min: 0.64, max: 0.74, frame: 'look-right' }
    ]
  }
};

export function normalizeMotionState(state) {
  return AVATAR_MOTION_STATES.includes(state) ? state : 'idle';
}

export function normalizeFrame(frame) {
  return AVATAR_FRAMES.includes(frame) ? frame : 'default';
}

export function getMotionProfile(recipe) {
  const style = recipe && recipe.style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';
  return BASE_PROFILES[style];
}

export function motionFrameAt(style, state, t = 0) {
  const safeStyle = style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';
  const safeState = normalizeMotionState(state);
  const time = Number.isFinite(t) ? t : 0;
  if (safeState === 'idle') {
    return BASE_PROFILES[safeStyle].getFrame(time);
  }
  return evaluateCycleFrames(time, STATE_FRAMES[safeState][safeStyle]);
}

// Returns the frame name for a recipe at a given state/time.
// Accepts (recipe, state, t), (recipe, t), or (recipe, { state, t }).
export function avatarFrame(recipe, state = 'idle', t = 0) {
  if (state && typeof state === 'object') {
    t = state.t ?? 0;
    state = state.state ?? 'idle';
  } else if (typeof state === 'number') {
    t = state;
    state = 'idle';
  }
  const style = recipe && recipe.style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';
  return motionFrameAt(style, state, t);
}

export function avatarMotionClass(state = 'idle', frame = 'default') {
  const safeState = normalizeMotionState(state);
  const safeFrame = normalizeFrame(frame);
  return `avatar-motion avatar-motion--${safeState} avatar-frame--${safeFrame}`;
}

export function recipeFrameOptions(baseOptions, frame, style) {
  const safeFrame = normalizeFrame(frame);
  const opts = { ...baseOptions };
  const safeStyle = style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';

  if (safeStyle === 'voxel-art') {
    if (safeFrame === 'blink') {
      opts.eyesVariant = ['closed'];
      opts.eyesProbability = 100;
    } else if (safeFrame === 'look-right') {
      opts.eyesVariant = ['side'];
      opts.eyesProbability = 100;
    } else if (safeFrame === 'talk') {
      opts.mouthVariant = ['bigSmile'];
      opts.mouthProbability = 100;
      opts.eyebrowsVariant = ['raised'];
      opts.eyebrowsProbability = 100;
    }
  } else if (safeStyle === 'voxel-bot') {
    if (safeFrame === 'talk') {
      opts.eyesVariant = ['happy'];
      opts.eyesProbability = 100;
      opts.mouthVariant = ['speaker'];
      opts.mouthProbability = 100;
    }
  }
  return opts;
}

function replaceEyesOffset(svg, x) {
  return svg.replace(
    /(<g id="eyes-[^"]+">)([\s\S]*?)(<\/g>)/,
    `$1<g transform="translate(${x} 0)">$2</g>$3`
  );
}

export function applyFrameSvg(svg, frame, style) {
  const safeFrame = normalizeFrame(frame);
  const safeStyle = style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';
  if (safeFrame === 'default') return svg;

  if (safeStyle === 'voxel-art') {
    if (safeFrame === 'blink') {
      return svg.replace(/class="va-blink-[^"]+"\s+opacity="0"/g, (match) =>
        match.replace('opacity="0"', 'opacity="1"')
      );
    }
    if (safeFrame === 'stretch') {
      return svg.replace(
        /<g class="va-upper">/g,
        '<g class="va-upper" transform="translate(0 -3.5)">'
      );
    }
    if (safeFrame === 'look-left') return replaceEyesOffset(svg, -2.5);
    if (safeFrame === 'look-right') return replaceEyesOffset(svg, 2.5);
    return svg;
  }

  if (safeFrame === 'blink') {
    return svg.replace(/class="vb-blink-[^"]+"\s+opacity="0"/g, (match) =>
      match.replace('opacity="0"', 'opacity="1"')
    );
  }
  if (safeFrame === 'stretch') {
    return svg
      .replace(/<g class="vb-upper">/g, '<g class="vb-upper" transform="translate(0 -2.5)">')
      .replace(/<g class="vb-head">/g, '<g class="vb-head" transform="translate(0 -2.5)">');
  }
  if (safeFrame === 'look-left') return replaceEyesOffset(svg, -2.5);
  if (safeFrame === 'look-right') return replaceEyesOffset(svg, 2.5);
  return svg;
}
