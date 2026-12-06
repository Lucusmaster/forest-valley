/**
 * source/scripts/overworld-photoreal.test.mjs
 * Automated unit tests for AgX curve monotonicity, texel-snapped shadow frustum stability & auto-exposure.
 */

import test from "node:test";
import assert from "node:assert/strict";
import {
  agxToneScalar,
  computeSnappedShadowTarget,
  AutoExposureController,
} from "../overworld-photoreal-math.js";
import { applyPhotorealAtmosphere } from "../atmosphere-photoreal.js";

test("AgX tone curve is strictly monotonic and smoothly rolls off HDR highlights", () => {
  let prev = -1;
  for (const x of [0, 0.1, 0.5, 1.0, 2.0, 5.0, 12.0]) {
    const y = agxToneScalar(x);
    assert.ok(y > prev && y <= 1.0, `Expected monotonic rolloff at x=${x}, got ${y}`);
    prev = y;
  }
});

test("computeSnappedShadowTarget aligns cleanly to world texel grid to prevent shadow swimming", () => {
  const s1 = computeSnappedShadowTarget(10.001, -4.002, 28, 2048);
  const s2 = computeSnappedShadowTarget(10.008, -4.005, 28, 2048);
  // Both positions fall within the same ~0.027m texel cell -> identical snapped coordinate
  assert.equal(s1.x, s2.x);
  assert.equal(s1.z, s2.z);
});

test("AutoExposureController smoothly lifts exposure under dense forest canopy", () => {
  const ctrl = new AutoExposureController();
  const bright = ctrl.update(1.0, 1.02, 0.0);
  const shady = ctrl.update(2.0, 1.02, 1.0);
  assert.ok(shady > bright + 0.08 && shady <= 1.24);
});

test("applyPhotorealAtmosphere preserves base keys while upgrading Key-to-Fill lighting ratios", () => {
  const res = applyPhotorealAtmosphere({
    dusk: { sunIntensity: 4.35, hemiIntensity: 1.94, customFlag: true },
  });
  assert.equal(res.dusk.customFlag, true);
  assert.ok(res.dusk.sunIntensity > 5.0);
  assert.ok(res.dusk.hemiIntensity < 1.3);
});
