import { Color, Vector3 } from "three";
import { applyPhotorealAtmosphere } from "./atmosphere-photoreal.js";

export const ATMOSPHERE_ORDER = ["morning", "day", "dusk", "twilight"];

export const ATMOSPHERE_PRESETS = applyPhotorealAtmosphere({
  morning: {
    id: "morning",
    name: "晨雾微光",
    note: "朝阳斜穿薄雾，溪面泛起清冽晨光。",
    audioMood: "morning",
    sunDir: [0.76, 0.34, -0.55],
    sunColor: "#ffe4be",
    sunIntensity: 3.9,
    hemiSky: "#cfe7ff",
    hemiGround: "#7e8c7f",
    hemiIntensity: 2.05,
    bounceColor: "#9cc4d8",
    bounceIntensity: 0.88,
    fogColor: "#a6bec3",
    fogDensity: 0.0112,
    mistColor: "#c2d9dc",
    mistAlpha: 1.25,
    skyCool: [0.68, 0.98, 1.32],
    skyWarm: [1.18, 1.02, 0.96],
    sunTint: [1.0, 0.84, 0.62],
    skyHorizon: [0.28, 0.36, 0.39],
    starStrength: 0.0,
    gradeShadow: [-0.035, 0.028, 0.075],
    gradeHighlight: [0.025, 0.016, 0.002],
    gradeBloom: [0.23, 0.21, 0.18],
    gradeScatterColor: [1.0, 0.86, 0.64],
    gradeScatter: 0.26,
    gradeSaturation: 1.03,
    exposure: 1.08,
    shaftColor: "#ffebc4",
    shaftOpacity: 0.92,
    lampScale: 0.24,
    fireflyStrength: 0.0,
  },
  day: {
    id: "day",
    name: "晴日林光",
    note: "日光高照林梢，溪底鹅卵石与焦散清晰通透。",
    audioMood: "day",
    sunDir: [0.54, 0.72, 0.43],
    sunColor: "#fff4df",
    sunIntensity: 4.45,
    hemiSky: "#d9eeff",
    hemiGround: "#86947c",
    hemiIntensity: 2.15,
    bounceColor: "#add6e6",
    bounceIntensity: 0.96,
    fogColor: "#9ebbc5",
    fogDensity: 0.0074,
    mistColor: "#b8d2d8",
    mistAlpha: 0.68,
    skyCool: [0.74, 1.12, 1.48],
    skyWarm: [1.15, 1.15, 1.12],
    sunTint: [1.0, 0.92, 0.78],
    skyHorizon: [0.31, 0.41, 0.46],
    starStrength: 0.0,
    gradeShadow: [-0.02, 0.018, 0.045],
    gradeHighlight: [0.018, 0.014, 0.005],
    gradeBloom: [0.20, 0.19, 0.17],
    gradeScatterColor: [1.0, 0.94, 0.82],
    gradeScatter: 0.16,
    gradeSaturation: 1.05,
    exposure: 1.06,
    shaftColor: "#fff2d6",
    shaftOpacity: 0.55,
    lampScale: 0.08,
    fireflyStrength: 0.0,
  },
  dusk: {
    id: "dusk",
    name: "暮色夕照",
    note: "夕阳低掠山脊，金晖落满溪湾与枝头。",
    audioMood: "dusk",
    sunDir: [0.87, 0.19, 0.43],
    sunColor: "#ffdbb4",
    sunIntensity: 4.35,
    hemiSky: "#d5e4ff",
    hemiGround: "#8c8984",
    hemiIntensity: 1.94,
    bounceColor: "#adcddd",
    bounceIntensity: 0.91,
    fogColor: "#94a7ae",
    fogDensity: 0.0098,
    mistColor: "#adc6cb",
    mistAlpha: 1.0,
    skyCool: [0.57, 0.87, 1.37],
    skyWarm: [1.13, 0.83, 1.18],
    sunTint: [1.0, 0.64, 0.37],
    skyHorizon: [0.20, 0.26, 0.29],
    starStrength: 0.04,
    gradeShadow: [-0.045, 0.025, 0.10],
    gradeHighlight: [0.024, 0.008, 0.002],
    gradeBloom: [0.245, 0.202, 0.188],
    gradeScatterColor: [1.0, 0.66, 0.36],
    gradeScatter: 0.34,
    gradeSaturation: 1.0,
    exposure: 1.08,
    shaftColor: "#ffd19a",
    shaftOpacity: 1.0,
    lampScale: 1.0,
    fireflyStrength: 0.18,
  },
  twilight: {
    id: "twilight",
    name: "蓝调星夜",
    note: "暮蓝浸染山谷，溪畔亮起挂灯与流萤。",
    audioMood: "twilight",
    sunDir: [-0.55, 0.44, -0.71],
    sunColor: "#8fb4e8",
    sunIntensity: 1.78,
    hemiSky: "#5f7da8",
    hemiGround: "#3a4654",
    hemiIntensity: 1.18,
    bounceColor: "#48688c",
    bounceIntensity: 0.56,
    fogColor: "#2d3f54",
    fogDensity: 0.0118,
    mistColor: "#456382",
    mistAlpha: 1.12,
    skyCool: [0.16, 0.28, 0.56],
    skyWarm: [0.28, 0.32, 0.58],
    sunTint: [0.68, 0.82, 1.0],
    skyHorizon: [0.055, 0.085, 0.145],
    starStrength: 1.0,
    gradeShadow: [-0.03, 0.015, 0.12],
    gradeHighlight: [-0.01, 0.012, 0.035],
    gradeBloom: [0.29, 0.23, 0.17],
    gradeScatterColor: [0.58, 0.74, 1.0],
    gradeScatter: 0.12,
    gradeSaturation: 0.96,
    exposure: 1.05,
    shaftColor: "#92b8e8",
    shaftOpacity: 0.34,
    lampScale: 1.75,
    fireflyStrength: 1.0,
  },
});

function vec3From(arr) {
  return new Vector3(arr[0], arr[1], arr[2]);
}

function normVec3From(arr) {
  return vec3From(arr).normalize();
}

export function createAtmosphereController(initialId = "dusk") {
  const startPreset = ATMOSPHERE_PRESETS[initialId] || ATMOSPHERE_PRESETS.dusk;
  let currentId = startPreset.id;
  let targetId = startPreset.id;
  let autoCycle = false;
  let cycleTimer = 0;

  const uniforms = {
    uSunDirection: { value: normVec3From(startPreset.sunDir) },
    uSunTint: { value: vec3From(startPreset.sunTint) },
    uSkyCool: { value: vec3From(startPreset.skyCool) },
    uSkyWarm: { value: vec3From(startPreset.skyWarm) },
    uSkyHorizon: { value: vec3From(startPreset.skyHorizon) },
    uStarStrength: { value: startPreset.starStrength },
    uSkyTime: { value: 0 },
    uFogColor: { value: new Color(startPreset.fogColor) },
    uMistColor: { value: new Color(startPreset.mistColor) },
    uMistAlpha: { value: startPreset.mistAlpha },
    uShaftColor: { value: new Color(startPreset.shaftColor) },
    uShaftOpacity: { value: startPreset.shaftOpacity },
    uLampScale: { value: startPreset.lampScale },
    uFireflyStrength: { value: startPreset.fireflyStrength },
    uShadowTint: { value: vec3From(startPreset.gradeShadow) },
    uHighlightTint: { value: vec3From(startPreset.gradeHighlight) },
    uBloomTint: { value: vec3From(startPreset.gradeBloom) },
    uSunScatterColor: { value: vec3From(startPreset.gradeScatterColor) },
    uSunScatterStrength: { value: startPreset.gradeScatter },
    uSaturation: { value: startPreset.gradeSaturation },
    uGradeStrength: { value: 1.0 },
    // Weather-driven atmospheric uniforms (shared by sky, ridges, water, mist, shafts)
    uCloudCover: { value: 0.28 },
    uCloudDarkness: { value: 0.02 },
    uCloudSpeed: { value: 1.0 },
    uCloudPhase: { value: 0.0 },
    uFogVeil: { value: 0.0 },
    uRainStrength: { value: 0.0 },
    uWindStrength: { value: 0.24 },
    uWeatherClear: { value: 1.0 },
    uLightningFlash: { value: 0.0 },
    uLightningDir: { value: new Vector3(0.24, 0.27, -0.93).normalize() },
    uShaderDetail: { value: 1.0 },
  };

  const lights = {
    sunColor: new Color(startPreset.sunColor),
    sunIntensity: startPreset.sunIntensity,
    hemiSky: new Color(startPreset.hemiSky),
    hemiGround: new Color(startPreset.hemiGround),
    hemiIntensity: startPreset.hemiIntensity,
    bounceColor: new Color(startPreset.bounceColor),
    bounceIntensity: startPreset.bounceIntensity,
    fogColor: new Color(startPreset.fogColor),
    fogDensity: startPreset.fogDensity,
    exposure: startPreset.exposure,
  };

  const scratch = {
    sunDir: new Vector3(),
    vec3: new Vector3(),
    color: new Color(),
  };

  function applyInstant(preset) {
    uniforms.uSunDirection.value.copy(normVec3From(preset.sunDir));
    uniforms.uSunTint.value.set(...preset.sunTint);
    uniforms.uSkyCool.value.set(...preset.skyCool);
    uniforms.uSkyWarm.value.set(...preset.skyWarm);
    uniforms.uSkyHorizon.value.set(...preset.skyHorizon);
    uniforms.uStarStrength.value = preset.starStrength;
    uniforms.uFogColor.value.set(preset.fogColor);
    uniforms.uMistColor.value.set(preset.mistColor);
    uniforms.uMistAlpha.value = preset.mistAlpha;
    uniforms.uShaftColor.value.set(preset.shaftColor);
    uniforms.uShaftOpacity.value = preset.shaftOpacity;
    uniforms.uLampScale.value = preset.lampScale;
    uniforms.uFireflyStrength.value = preset.fireflyStrength;
    uniforms.uShadowTint.value.set(...preset.gradeShadow);
    uniforms.uHighlightTint.value.set(...preset.gradeHighlight);
    uniforms.uBloomTint.value.set(...preset.gradeBloom);
    uniforms.uSunScatterColor.value.set(...preset.gradeScatterColor);
    uniforms.uSunScatterStrength.value = preset.gradeScatter;
    uniforms.uSaturation.value = preset.gradeSaturation;

    lights.sunColor.set(preset.sunColor);
    lights.sunIntensity = preset.sunIntensity;
    lights.hemiSky.set(preset.hemiSky);
    lights.hemiGround.set(preset.hemiGround);
    lights.hemiIntensity = preset.hemiIntensity;
    lights.bounceColor.set(preset.bounceColor);
    lights.bounceIntensity = preset.bounceIntensity;
    lights.fogColor.set(preset.fogColor);
    lights.fogDensity = preset.fogDensity;
    lights.exposure = preset.exposure;
    currentId = preset.id;
  }

  function setPreset(id, instant = false) {
    const preset = ATMOSPHERE_PRESETS[id];
    if (!preset) return getState();
    targetId = preset.id;
    if (instant) applyInstant(preset);
    return getState();
  }

  function cycle() {
    const idx = ATMOSPHERE_ORDER.indexOf(targetId);
    const nextId = ATMOSPHERE_ORDER[(idx + 1) % ATMOSPHERE_ORDER.length];
    return setPreset(nextId, false);
  }

  function setAutoCycle(enabled) {
    autoCycle = Boolean(enabled);
    if (!autoCycle) cycleTimer = 0;
  }

  function getState() {
    const p = ATMOSPHERE_PRESETS[targetId];
    return {
      id: targetId,
      activeId: currentId,
      name: p.name,
      note: p.note,
      autoCycle,
      starStrength: uniforms.uStarStrength.value,
      fireflyStrength: uniforms.uFireflyStrength.value,
      lampScale: uniforms.uLampScale.value,
      audioMood: p.audioMood,
    };
  }

  function lerpNum(a, b, k) {
    return a + (b - a) * k;
  }

  function update(dt, time = 0) {
    uniforms.uSkyTime.value = time;
    if (autoCycle && dt > 0) {
      cycleTimer += dt;
      if (cycleTimer >= 72) {
        cycleTimer = 0;
        cycle();
      }
    }
    const target = ATMOSPHERE_PRESETS[targetId];
    const k = dt > 0 ? 1 - Math.exp(-2.4 * Math.min(dt, 0.1)) : 1;

    scratch.sunDir.set(...target.sunDir).normalize();
    uniforms.uSunDirection.value.lerp(scratch.sunDir, k).normalize();
    uniforms.uSunTint.value.lerp(scratch.vec3.set(...target.sunTint), k);
    uniforms.uSkyCool.value.lerp(scratch.vec3.set(...target.skyCool), k);
    uniforms.uSkyWarm.value.lerp(scratch.vec3.set(...target.skyWarm), k);
    uniforms.uSkyHorizon.value.lerp(scratch.vec3.set(...target.skyHorizon), k);
    uniforms.uStarStrength.value = lerpNum(uniforms.uStarStrength.value, target.starStrength, k);
    uniforms.uFogColor.value.lerp(scratch.color.set(target.fogColor), k);
    uniforms.uMistColor.value.lerp(scratch.color.set(target.mistColor), k);
    uniforms.uMistAlpha.value = lerpNum(uniforms.uMistAlpha.value, target.mistAlpha, k);
    uniforms.uShaftColor.value.lerp(scratch.color.set(target.shaftColor), k);
    uniforms.uShaftOpacity.value = lerpNum(uniforms.uShaftOpacity.value, target.shaftOpacity, k);
    uniforms.uLampScale.value = lerpNum(uniforms.uLampScale.value, target.lampScale, k);
    uniforms.uFireflyStrength.value = lerpNum(uniforms.uFireflyStrength.value, target.fireflyStrength, k);
    uniforms.uShadowTint.value.lerp(scratch.vec3.set(...target.gradeShadow), k);
    uniforms.uHighlightTint.value.lerp(scratch.vec3.set(...target.gradeHighlight), k);
    uniforms.uBloomTint.value.lerp(scratch.vec3.set(...target.gradeBloom), k);
    uniforms.uSunScatterColor.value.lerp(scratch.vec3.set(...target.gradeScatterColor), k);
    uniforms.uSunScatterStrength.value = lerpNum(uniforms.uSunScatterStrength.value, target.gradeScatter, k);
    uniforms.uSaturation.value = lerpNum(uniforms.uSaturation.value, target.gradeSaturation, k);

    lights.sunColor.lerp(scratch.color.set(target.sunColor), k);
    lights.sunIntensity = lerpNum(lights.sunIntensity, target.sunIntensity, k);
    lights.hemiSky.lerp(scratch.color.set(target.hemiSky), k);
    lights.hemiGround.lerp(scratch.color.set(target.hemiGround), k);
    lights.hemiIntensity = lerpNum(lights.hemiIntensity, target.hemiIntensity, k);
    lights.bounceColor.lerp(scratch.color.set(target.bounceColor), k);
    lights.bounceIntensity = lerpNum(lights.bounceIntensity, target.bounceIntensity, k);
    lights.fogColor.lerp(scratch.color.set(target.fogColor), k);
    lights.fogDensity = lerpNum(lights.fogDensity, target.fogDensity, k);
    lights.exposure = lerpNum(lights.exposure, target.exposure, k);

    if (k >= 0.99 || Math.abs(lights.sunIntensity - target.sunIntensity) < 0.02) {
      currentId = targetId;
    }
  }

  function syncWeather(profile, dt, flash = 0, lightningDir = null, instant = false) {
    if (!profile) return;
    const kw = instant || dt <= 0 ? 1 : 1 - Math.exp(-1.85 * Math.min(dt, 0.1));
    uniforms.uCloudCover.value = lerpNum(uniforms.uCloudCover.value, profile.cloudCover, kw);
    uniforms.uCloudDarkness.value = lerpNum(uniforms.uCloudDarkness.value, profile.cloudDarkness, kw);
    uniforms.uCloudSpeed.value = lerpNum(uniforms.uCloudSpeed.value, profile.cloudSpeed, kw);
    uniforms.uFogVeil.value = lerpNum(uniforms.uFogVeil.value, profile.fogVeil, kw);
    uniforms.uRainStrength.value = lerpNum(uniforms.uRainStrength.value, profile.rainStrength, kw);
    uniforms.uWindStrength.value = lerpNum(uniforms.uWindStrength.value, profile.windStrength, kw);
    uniforms.uWeatherClear.value = lerpNum(uniforms.uWeatherClear.value, profile.clearSky, kw);
    if (dt > 0) {
      uniforms.uCloudPhase.value += Math.min(dt, 0.1) * uniforms.uCloudSpeed.value;
    }
    uniforms.uLightningFlash.value = flash;
    if (lightningDir) {
      uniforms.uLightningDir.value.set(lightningDir[0], lightningDir[1], lightningDir[2]).normalize();
    }
  }

  return {
    uniforms,
    lights,
    setPreset,
    cycle,
    setAutoCycle,
    isAutoCycle: () => autoCycle,
    getState,
    getPresetId: () => targetId,
    update,
    syncWeather,
  };
}
