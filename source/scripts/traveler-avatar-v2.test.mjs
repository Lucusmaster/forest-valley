/**
 * source/scripts/traveler-avatar-v2.test.mjs
 * Automated unit tests for EyeBlinkController, candle flicker & blob shadow grounding math.
 */

import test from "node:test";
import assert from "node:assert/strict";
import {
  EyeBlinkController,
  computeLanternFlicker,
  computeBlobShadowParams,
} from "../traveler-avatar-v2-math.js";

test("EyeBlinkController stays open between intervals and blinks smoothly over 0.14s", () => {
  const ctrl = new EyeBlinkController(0.0);
  assert.equal(ctrl.update(1.0), 0);
  assert.equal(ctrl.update(2.4), 0);
  const midBlink = ctrl.update(0.17);
  assert.ok(midBlink > 0.85 && midBlink <= 1.0, `Expected near-closed blink, got ${midBlink}`);
  assert.equal(ctrl.update(0.2), 0);
});

test("computeLanternFlicker stays within organic bounds and boosts during chime", () => {
  for (let t = 0; t < 10; t += 0.37) {
    const base = computeLanternFlicker(t, 0);
    assert.ok(base >= 0.88 && base <= 1.12);
    const chimed = computeLanternFlicker(t, 1);
    assert.ok(chimed > base + 0.7);
  }
});

test("computeBlobShadowParams scales and fades smoothly with ground clearance and sitBlend", () => {
  const grounded = computeBlobShadowParams(0, 0);
  const sitting = computeBlobShadowParams(0, 1);
  const jumpingHigh = computeBlobShadowParams(2.5, 0);

  assert.ok(sitting.scale > grounded.scale);
  assert.ok(grounded.opacity > 0.8);
  assert.equal(jumpingHigh.opacity, 0);
});
