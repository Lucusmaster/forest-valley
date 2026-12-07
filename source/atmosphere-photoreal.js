/**
 * source/atmosphere-photoreal.js
 * Photorealistic / Cinema Relighting Overrides for Forest Valley's 4 Atmosphere Presets.
 * Fixes washed-out WebGL fill light by tightening Key-to-Fill ratios, deepening earthy bounce,
 * boosting IBL reflection contrast (0.52 -> 0.85), and tuning atmospheric scattering.
 */

export const PHOTOREAL_PRESET_OVERRIDES = {
  morning: {
    sunIntensity: 5.1,
    sunColor: 0xffddb0,
    hemiSky: 0xb7dcff,
    hemiGround: 0x354337,
    hemiIntensity: 1.24,
    bounceColor: 0x7eb4cc,
    bounceIntensity: 0.52,
    fogColor: 0x9ab4bc,
    fogDensity: 0.0092,
    iblIntensity: 0.85,
    exposure: 1.04,
    saturation: 1.06,
    shadowTint: [-0.04, 0.015, 0.085],
    highlightTint: [0.04, 0.022, 0.004],
    sunScatter: 0.36,
  },
  day: {
    sunIntensity: 5.6,
    sunColor: 0xfff2d8,
    hemiSky: 0xc2e4ff,
    hemiGround: 0x3a4735,
    hemiIntensity: 1.32,
    bounceColor: 0x8cc2d8,
    bounceIntensity: 0.56,
    fogColor: 0x8eb0be,
    fogDensity: 0.0062,
    iblIntensity: 0.88,
    exposure: 1.02,
    saturation: 1.08,
    shadowTint: [-0.025, 0.012, 0.055],
    highlightTint: [0.028, 0.018, 0.006],
    sunScatter: 0.24,
  },
  dusk: {
    sunIntensity: 5.4,
    sunColor: 0xffc68a,
    hemiSky: 0xa2bce8,
    hemiGround: 0x342f2d,
    hemiIntensity: 1.12,
    bounceColor: 0x829eb5,
    bounceIntensity: 0.48,
    fogColor: 0x7d8f99,
    fogDensity: 0.0086,
    iblIntensity: 0.86,
    exposure: 1.06,
    saturation: 1.04,
    shadowTint: [-0.05, 0.018, 0.11],
    highlightTint: [0.045, 0.015, 0.002],
    sunScatter: 0.44,
  },
  twilight: {
    sunIntensity: 2.35,
    sunColor: 0x8eb8f0,
    hemiSky: 0x48648f,
    hemiGround: 0x1a222b,
    hemiIntensity: 0.78,
    bounceColor: 0x385478,
    bounceIntensity: 0.36,
    fogColor: 0x1e2e40,
    fogDensity: 0.0102,
    iblIntensity: 0.78,
    exposure: 1.05,
    saturation: 1.0,
    shadowTint: [-0.035, 0.012, 0.13],
    highlightTint: [-0.005, 0.014, 0.042],
    sunScatter: 0.18,
  },
};

// Weather clear-sky weight drives the key-to-fill ratio on the forward path.
export const MOBILE_RELIGHTING = {
  sunBoost: 0.10,
  hemiReduction: 0.26,
  bounceReduction: 0.34,
  fogReduction: 0.20,
};

/** Merge photoreal overrides onto an existing atmosphere preset object */
export function applyPhotorealAtmosphere(basePresets) {
  const merged = {};
  for (const [key, preset] of Object.entries(basePresets)) {
    const ov = PHOTOREAL_PRESET_OVERRIDES[key] || {};
    merged[key] = {
      ...preset,
      ...ov,
      ...(ov.shadowTint ? { gradeShadow: ov.shadowTint } : {}),
      ...(ov.highlightTint ? { gradeHighlight: ov.highlightTint } : {}),
      ...(ov.saturation !== undefined ? { gradeSaturation: ov.saturation } : {}),
      ...(ov.sunScatter !== undefined ? { gradeScatter: ov.sunScatter } : {}),
    };
  }
  return merged;
}
