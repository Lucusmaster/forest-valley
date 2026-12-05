export const focusPresets = Object.freeze({ campfire: "篝火伴读", lakeside: "溪畔专注" });
export const focusDurations = Object.freeze({ 25: "一盏茶", 45: "半卷书" });
export const focusFrameInterval = 32;

const SHOT_DURATION = 24;
const DISSOLVE_HALF = 0.72;

// Curated multi-shot cinematic reels for Companion Focus.
// Coordinates are relative to each anchor ({ fire } for campfire, { px, pz } for lakeside)
// so every framing stays grounded to real terrain and architecture.
export const focusReels = Object.freeze({
  campfire: Object.freeze([
    {
      id: "fire-intimacy",
      name: "炉火近景",
      duration: SHOT_DURATION,
      fov: 58,
      arc: 0.16,
      from: [-2.45, 1.55, 1.28],
      to: [-1.95, 1.05, 1.16],
      lookFrom: [0.0, 0.0, 0.72],
      lookTo: [0.45, -0.35, 0.85],
    },
    {
      id: "ember-orbit",
      name: "绕火慢摇",
      duration: SHOT_DURATION,
      fov: 60,
      arc: 0.36,
      from: [0.85, -2.45, 1.42],
      to: [-1.35, -2.85, 1.32],
      lookFrom: [-0.15, 0.15, 0.78],
      lookTo: [0.35, 1.15, 1.05],
    },
    {
      id: "canopy-sky",
      name: "林冠天色",
      duration: SHOT_DURATION,
      fov: 64,
      arc: 0.22,
      from: [-1.85, -2.1, 1.08],
      to: [-0.65, -2.6, 1.24],
      lookFrom: [0.15, 0.25, 1.25],
      lookTo: [1.4, 2.2, 3.45],
    },
    {
      id: "camp-craft",
      name: "营地雅趣",
      duration: SHOT_DURATION,
      fov: 56,
      arc: -0.24,
      from: [2.6, -4.2, 1.32],
      to: [4.2, -1.8, 1.28],
      lookFrom: [0.5, -1.4, 1.05],
      lookTo: [-0.2, 0.2, 0.86],
    },
    {
      id: "sanctuary-wide",
      name: "空地全景",
      duration: SHOT_DURATION,
      fov: 62,
      arc: 0.30,
      from: [-4.6, 3.6, 2.25],
      to: [-5.4, 4.4, 2.55],
      lookFrom: [0.2, -0.2, 0.95],
      lookTo: [1.2, -1.0, 1.15],
    },
  ]),
  lakeside: Object.freeze([
    {
      id: "pavilion-gaze",
      name: "水亭望湖",
      duration: SHOT_DURATION,
      fov: 58,
      arc: 0.16,
      from: [-1.76, 0.90, 1.27],
      to: [-1.15, 0.62, 1.22],
      lookFrom: [-0.30, -7.2, 0.38],
      lookTo: [0.65, -6.6, 0.55],
    },
    {
      id: "water-skim",
      name: "贴水低掠",
      duration: SHOT_DURATION,
      fov: 56,
      arc: 0.32,
      from: [-5.1, -2.6, 0.82],
      to: [-3.5, -4.2, 0.88],
      lookFrom: [0.4, -1.2, 0.65],
      lookTo: [1.2, 0.2, 1.15],
    },
    {
      id: "tea-eaves",
      name: "茶烟飞檐",
      duration: SHOT_DURATION,
      fov: 55,
      arc: 0.28,
      from: [2.55, 1.75, 1.35],
      to: [1.85, 2.45, 1.52],
      lookFrom: [0.0, 0.0, 0.96],
      lookTo: [-0.3, -0.4, 1.65],
    },
    {
      id: "pagoda-sky",
      name: "远眺望月塔",
      duration: SHOT_DURATION,
      fov: 60,
      arc: -0.18,
      from: [2.35, -2.1, 1.36],
      to: [3.25, -1.35, 1.48],
      lookFrom: [5.2, -5.6, 1.35],
      lookTo: [6.4, -4.8, 2.65],
    },
    {
      id: "moon-lake-wide",
      name: "月湖全景",
      duration: SHOT_DURATION,
      fov: 62,
      arc: 0.35,
      from: [-7.4, -8.8, 2.45],
      to: [-6.1, -7.8, 2.25],
      lookFrom: [0.2, -0.4, 1.25],
      lookTo: [0.6, 0.4, 1.40],
    },
  ]),
});

export const retreatPresets = Object.freeze({
  lakeside: "月湖静坐",
  campfire: "篝火听雨",
});
export const retreatMinutes = 2;

export class CompanionFocus {
  start(preset, minutes, now) {
    if (this.session || !Object.hasOwn(focusPresets, preset) || ![25, 45].includes(minutes)) return false;
    this.session = { preset, minutes, startedAt: now, mode: "focus" };
    return true;
  }
  startRetreat(preset = "lakeside", minutes = retreatMinutes, now = performance.now()) {
    if (this.session || !Object.hasOwn(retreatPresets, preset) || !Number.isFinite(minutes) || minutes <= 0 || minutes > 15) return false;
    this.session = { preset, minutes, startedAt: now, mode: "retreat" };
    return true;
  }
  isRetreat() {
    return this.session?.mode === "retreat";
  }
  progress(now) {
    const session = this.session;
    return session ? Math.max(0, Math.min(1, (now - session.startedAt) / (session.minutes * 60000))) : 0;
  }
  finish() {
    const session = this.session;
    this.session = null;
    return session;
  }
  stats() {
    return { active: !!this.session, preset: this.session?.preset ?? null,
      minutes: this.session?.minutes ?? null, throttledFps: this.session ? 30 : null };
  }
}

export function focusDrift(seconds, reducedMotion) {
  return reducedMotion ? 0 : Math.sin(seconds * .17) * .085;
}

function easeInOutSine(t) {
  const c = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

// Evaluates the active shot, normalized motion progress, and warm-dark dissolve opacity
// across shot transitions. Always stays still on shot 0 when reducedMotion is enabled.
export function evaluateFocusShot(preset, seconds, shotOffset = 0, reducedMotion = false) {
  const reel = focusReels[preset] || focusReels.campfire;
  const count = reel.length;
  if (reducedMotion) {
    const idx = ((shotOffset % count) + count) % count;
    const shot = reel[idx];
    return {
      shot,
      shotIndex: idx,
      shotCount: count,
      shotName: shot.name,
      t: 0,
      ease: 0,
      fadeOpacity: 0,
    };
  }
  const safeSec = Math.max(0, seconds);
  const autoIndex = Math.floor(safeSec / SHOT_DURATION);
  const localTime = safeSec - autoIndex * SHOT_DURATION;
  const idx = (((autoIndex + shotOffset) % count) + count) % count;
  const shot = reel[idx];
  const dur = shot.duration || SHOT_DURATION;
  const t = Math.max(0, Math.min(1, localTime / dur));
  const ease = easeInOutSine(t);

  // Soft warm-dark dissolve only across cuts (skip initial fade-in on very first frame of shot 0)
  let fadeOpacity = 0;
  if (safeSec > 1.5 && localTime < DISSOLVE_HALF) {
    fadeOpacity = 0.62 * (1 - localTime / DISSOLVE_HALF);
  } else if (dur - localTime < DISSOLVE_HALF) {
    fadeOpacity = 0.62 * (1 - (dur - localTime) / DISSOLVE_HALF);
  }
  return {
    shot,
    shotIndex: idx,
    shotCount: count,
    shotName: shot.name,
    t,
    ease,
    fadeOpacity: Math.max(0, Math.min(0.65, fadeOpacity)),
  };
}

// Meditative breathing gaze drift when sitting/resting quietly without manual mouse input.
export function restCameraDrift(idleSeconds, reducedMotion = false) {
  if (reducedMotion || idleSeconds <= 0) {
    return { yaw: 0, pitch: 0, fovDelta: 0 };
  }
  const ramp = Math.min(1, idleSeconds / 3.5);
  const smoothRamp = ramp * ramp * (3 - 2 * ramp);
  return {
    yaw: Math.sin(idleSeconds * 0.14) * 0.16 * smoothRamp,
    pitch: (0.045 + 0.055 * Math.sin(idleSeconds * 0.095 - 0.6)) * smoothRamp,
    fovDelta: -4.5 * smoothRamp,
  };
}
