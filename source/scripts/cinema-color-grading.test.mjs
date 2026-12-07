import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CINEMA_PRESETS,
  CINEMA_PRESET_LIST,
  evaluateAgxFilmicCurve,
  lerpCinemaPreset,
} from '../cinema-color-presets.js';

test('1. All 6 professional photography presets define complete 3-way wheels and optical parameters', () => {
  assert.equal(CINEMA_PRESET_LIST.length, 6);
  for (const p of CINEMA_PRESET_LIST) {
    assert.equal(p.lift.length, 3);
    assert.equal(p.gamma.length, 3);
    assert.equal(p.gain.length, 3);
    assert.ok(p.exposure < 1.0, `Preset ${p.id} should pull down chalky exposure (<1.0)`);
    assert.ok(p.halation > 0 && p.halation <= 0.4);
  }
});

test('2. AgX filmic curve rolls off bright white plaster walls smoothly without harsh clipping', () => {
  const dark = evaluateAgxFilmicCurve(0.05);
  const mid = evaluateAgxFilmicCurve(0.5);
  const brightWall = evaluateAgxFilmicCurve(1.4);
  const extremeSun = evaluateAgxFilmicCurve(4.0);

  assert.ok(dark < 0.12, 'Shadows stay deep and sculptural');
  assert.ok(mid > 0.35 && mid < 0.72);
  assert.ok(brightWall < 0.96 && brightWall > mid, 'Bright plaster retains subtle luminance detail');
  assert.ok(extremeSun <= 1.0 && extremeSun > brightWall);
});

test('3. Preset crossfade interpolation blends cleanly between Classic Jiangnan and CineStill Dusk', () => {
  const a = CINEMA_PRESETS['classic-jiangnan'];
  const b = CINEMA_PRESETS['cinestill-dusk'];
  const mid = lerpCinemaPreset(a, b, 0.5);
  assert.ok(Math.abs(mid.halation - (a.halation + b.halation) * 0.5) < 1e-6);
  assert.ok(Math.abs(mid.lift[2] - (a.lift[2] + b.lift[2]) * 0.5) < 1e-6);
});
