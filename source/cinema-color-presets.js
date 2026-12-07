/**
 * cinema-color-presets.js
 *
 * 6 Professional Photography & Cinema Color-Grading Presets for Forest Valley.
 * Zero external dependencies — shared by the GPU Uber-Post shader, Photo Mode UI,
 * and automated unit tests.
 *
 * Specifically engineered to cure washed-out chalky white plaster walls & digital micro-noise
 * ("太白噪") using AgX filmic highlight roll-off, 3-way Lift/Gamma/Gain split-toning,
 * selective foliage HSL sculpting, and subtle optical halation.
 */

export const DEFAULT_CINEMA_PRESET = 'fujifilm-velvia';

export const CINEMA_PRESETS = {
  'classic-jiangnan': {
    id: 'classic-jiangnan',
    name: '江南青绿',
    subtitle: '富士 Classic Chrome × 徽派园林',
    exposure: 0.94,        // Gently pulls down overexposed white plaster walls
    contrast: 1.12,        // Sculptural shadow depth under roof eaves & moon gate
    saturation: 0.96,      // Restrained editorial color (never garish digital)
    vibrance: 0.14,
    // 3-Way DaVinci Color Wheels (RGB multipliers around 1.0 / offsets around 0.0)
    lift:  [-0.018, -0.008,  0.006], // Deep cool ink-slate shadows (黛青暗部)
    gamma: [ 1.015,  1.005,  0.980], // Clean organic midtones
    gain:  [ 1.035,  1.008,  0.945], // Creamy warm ivory-parchment highlights (消除惨白)
    // Selective Foliage & Sky Sculpting
    greenHueShift: -0.045, // Shifts digital lime-green toward painterly pine/bamboo jade
    greenSatScale:  0.84,  // Tames noisy bright grass
    redSatScale:    1.14,  // Enriches maple cinnabar red
    yellowLumScale: 0.92,  // Adds rich soil weight to sunlit ochre ground
    // Optical Lens Craft
    halation: 0.18,        // Soft warm glow around backlit canopy leaves (kills digital white noise)
    vignette: 0.22,        // Subtle Leica-style framing around the Moon Gate
    grain:    0.012,       // Ultra-fine organic film texture (never gritty digital noise)
    chromaRetention: 1.0,  // Full color
  },

  'kodak-portra': {
    id: 'kodak-portra',
    name: '柯达晨雾',
    subtitle: 'Kodak Portra 400 · 丝滑暖调柔光',
    exposure: 0.97,
    contrast: 1.04,
    saturation: 0.94,
    vibrance: 0.16,
    lift:  [ 0.008,  0.004, -0.004], // Velvety warm lifted shadows
    gamma: [ 1.030,  1.010,  0.965],
    gain:  [ 1.055,  1.015,  0.930], // Golden sunlit pearl highlights
    greenHueShift: -0.030,
    greenSatScale:  0.80,
    redSatScale:    1.08,
    yellowLumScale: 0.96,
    halation: 0.26,
    vignette: 0.18,
    grain:    0.016,
    chromaRetention: 1.0,
  },

  'fujifilm-velvia': {
    id: 'fujifilm-velvia',
    name: '富士翠谷',
    subtitle: 'Fujifilm Velvia 50 · 反转片立体通透（默认推荐）',
    exposure: 0.93,
    contrast: 1.20,
    saturation: 1.08,
    vibrance: 0.22,
    lift:  [-0.024, -0.014, -0.002], // Deep punchy blacks
    gamma: [ 1.000,  1.018,  0.995],
    gain:  [ 1.025,  1.012,  0.970],
    greenHueShift: -0.055,
    greenSatScale:  0.98,
    redSatScale:    1.22,
    yellowLumScale: 0.90,
    halation: 0.14,
    vignette: 0.24,
    grain:    0.008,
    chromaRetention: 1.0,
  },

  'hasselblad-natural': {
    id: 'hasselblad-natural',
    name: '哈苏自然',
    subtitle: 'HNCS + AgX · 真实中画幅光学质感',
    exposure: 0.95,
    contrast: 1.10,
    saturation: 0.98,
    vibrance: 0.10,
    lift:  [-0.012, -0.010, -0.006],
    gamma: [ 1.005,  1.002,  0.995],
    gain:  [ 1.015,  1.008,  0.985],
    greenHueShift: -0.025,
    greenSatScale:  0.88,
    redSatScale:    1.05,
    yellowLumScale: 0.94,
    halation: 0.10,
    vignette: 0.16,
    grain:    0.006,
    chromaRetention: 1.0,
  },

  'cinestill-dusk': {
    id: 'cinestill-dusk',
    name: '电影暮色',
    subtitle: 'CineStill 800T · 青蓝暗部 × 琥珀光晕',
    exposure: 0.91,
    contrast: 1.18,
    saturation: 1.02,
    vibrance: 0.18,
    lift:  [-0.026, -0.006,  0.024], // Signature cool cyan-indigo cinema shadows
    gamma: [ 0.985,  1.005,  1.030],
    gain:  [ 1.065,  0.985,  0.890], // Warm tungsten amber highlights
    greenHueShift: -0.060,
    greenSatScale:  0.76,
    redSatScale:    1.18,
    yellowLumScale: 0.88,
    halation: 0.34,                  // Iconic CineStill warm highlight halation
    vignette: 0.28,
    grain:    0.018,
    chromaRetention: 1.0,
  },

  'leica-ink': {
    id: 'leica-ink',
    name: '徕卡水墨',
    subtitle: 'Leica Monochrom × 留红徽派写意',
    exposure: 0.94,
    contrast: 1.26,
    saturation: 0.85,
    vibrance: 0.0,
    lift:  [-0.022, -0.018, -0.014],
    gamma: [ 1.000,  1.000,  0.992],
    gain:  [ 1.020,  1.010,  0.980],
    greenHueShift: 0.0,
    greenSatScale:  0.15,
    redSatScale:    1.25, // Keeps faint cinnabar maple & lantern warmth in ink-wash world
    yellowLumScale: 0.92,
    halation: 0.16,
    vignette: 0.30,
    grain:    0.022,
    chromaRetention: 0.16, // Subtle selective color retention
  },
};

export const CINEMA_PRESET_LIST = Object.values(CINEMA_PRESETS);

/**
 * Pure AgX-inspired Filmic Tone Mapping curve (unit-testable in Node, mirrors GLSL shader).
 * Guarantees bright white plaster walls roll off smoothly to creamy ivory instead of harsh clipping.
 */
export function evaluateAgxFilmicCurve(linearValue) {
  const x = Math.max(0, linearValue);
  // Smooth S-curve with gentle shadow toe and high-dynamic-range shoulder roll-off
  const a = 2.42;
  const b = 0.04;
  const c = 2.38;
  const d = 0.62;
  const e = 0.15;
  const mapped = (x * (a * x + b)) / (x * (c * x + d) + e);
  return Math.max(0, Math.min(1, mapped));
}

/**
 * Smoothly interpolates between two presets (e.g., when switching filters in Photo Mode or
 * transitioning automatically between Clear Day and Rainy Overcast).
 */
export function lerpCinemaPreset(presetA, presetB, t) {
  const k = Math.max(0, Math.min(1, t));
  const mix = (a, b) => a + (b - a) * k;
  const mix3 = (a, b) => [mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2])];

  return {
    exposure: mix(presetA.exposure, presetB.exposure),
    contrast: mix(presetA.contrast, presetB.contrast),
    saturation: mix(presetA.saturation, presetB.saturation),
    vibrance: mix(presetA.vibrance, presetB.vibrance),
    lift: mix3(presetA.lift, presetB.lift),
    gamma: mix3(presetA.gamma, presetB.gamma),
    gain: mix3(presetA.gain, presetB.gain),
    greenHueShift: mix(presetA.greenHueShift, presetB.greenHueShift),
    greenSatScale: mix(presetA.greenSatScale, presetB.greenSatScale),
    redSatScale: mix(presetA.redSatScale, presetB.redSatScale),
    yellowLumScale: mix(presetA.yellowLumScale, presetB.yellowLumScale),
    halation: mix(presetA.halation, presetB.halation),
    vignette: mix(presetA.vignette, presetB.vignette),
    grain: mix(presetA.grain, presetB.grain),
    chromaRetention: mix(presetA.chromaRetention, presetB.chromaRetention),
  };
}
