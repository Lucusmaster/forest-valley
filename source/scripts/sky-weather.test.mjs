import test from "node:test";
import assert from "node:assert/strict";
import { ValleyWeather, WEATHER_PROFILES, getWeatherProfile, weatherLabels } from "../weather.js";
import { createAtmosphereController } from "../atmosphere.js";

test("all six weather types have valid atmospheric profiles", () => {
  for (const id of Object.keys(weatherLabels)) {
    const p = getWeatherProfile(id);
    assert.equal(p, WEATHER_PROFILES[id]);
    assert.ok(p.cloudCover >= 0 && p.cloudCover <= 1, `${id} cloudCover in [0,1]`);
    assert.ok(p.cloudDarkness >= 0 && p.cloudDarkness <= 1, `${id} cloudDarkness in [0,1]`);
    assert.ok(p.fogVeil >= 0 && p.fogVeil <= 1, `${id} fogVeil in [0,1]`);
    assert.ok(p.rainStrength >= 0 && p.rainStrength <= 1, `${id} rainStrength in [0,1]`);
    assert.ok(p.windStrength >= 0 && p.windStrength <= 1, `${id} windStrength in [0,1]`);
    assert.ok(p.fogDensityMul > 0.5 && p.fogDensityMul < 3.0, `${id} fogDensityMul reasonable`);
  }
  assert.ok(WEATHER_PROFILES.rain.rainStrength > 0.8);
  assert.ok(WEATHER_PROFILES.thunder.cloudCover > WEATHER_PROFILES.sunny.cloudCover);
  assert.ok(WEATHER_PROFILES.fog.fogVeil > 0.75);
  assert.ok(WEATHER_PROFILES.wind.cloudSpeed > WEATHER_PROFILES.sunny.cloudSpeed * 2);
});

test("ValleyWeather produces double-pulse lightning envelope and respects reduceMotion", () => {
  const w = new ValleyWeather();
  w.set("thunder", 10);
  w.triggerThunder(12, 0.4);
  assert.equal(w.strikeCount, 1);
  const len = Math.hypot(...w.lightningDir);
  assert.ok(Math.abs(len - 1) < 1e-4, "lightningDir is normalized");

  const peak1 = w.update(12.04, false);
  const dip = w.update(12.21, false);
  const peak2 = w.update(12.28, false);
  const end = w.update(12.80, false);
  assert.ok(peak1 > 0.7, `primary flash peak expected >0.7, got ${peak1}`);
  assert.ok(peak2 > dip, `secondary rebound (${peak2}) should exceed mid dip (${dip})`);
  assert.equal(end, 0, "flash should decay to 0 after flashDuration");
  assert.equal(w.update(12.04, true), 0, "reduceMotion suppresses lightning flash");
});

test("atmosphere.syncWeather smoothly interpolates uniforms and advances cloud phase monotonically", () => {
  const atm = createAtmosphereController("dusk");
  const rain = getWeatherProfile("rain");
  const wind = getWeatherProfile("wind");
  atm.syncWeather(rain, 0.1, 0, null, false);
  const phase1 = atm.uniforms.uCloudPhase.value;
  assert.ok(phase1 > 0);
  assert.ok(atm.uniforms.uRainStrength.value > 0 && atm.uniforms.uRainStrength.value < 1);

  atm.syncWeather(wind, 0.1, 0.85, [0.3, 0.25, -0.9], false);
  assert.ok(atm.uniforms.uCloudPhase.value > phase1, "cloud phase never jumps backward");
  assert.equal(atm.uniforms.uLightningFlash.value, 0.85);
});
