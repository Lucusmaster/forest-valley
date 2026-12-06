/**
 * source/scripts/secret-realm-v6.test.mjs
 * Automated unit tests for V6 additions: Updraft lift physics & Celestial Astrolabe alignment.
 */

import test from "node:test";
import assert from "node:assert/strict";

function computeUpdraftLift(playerPos, vortex, active = true) {
  if (!active) return 0;
  const horiz = Math.hypot(playerPos.x - vortex.x, playerPos.z - vortex.z);
  const relY = playerPos.y - vortex.y;
  if (horiz <= vortex.radius && relY >= -0.5 && relY <= vortex.height) {
    return 6.8 * (1 - Math.max(0, relY / vortex.height) * 0.25);
  }
  return 0;
}

function isAstrolabeAligned(steps) {
  return steps.every((s) => ((s % 4) + 4) % 4 === 0);
}

test("Updraft wind vortex applies smooth vertical lift only inside active cylinder", () => {
  const vortex = { x: -24, y: 1.0, z: 0, radius: 2.2, height: 11.5 };
  assert.ok(computeUpdraftLift({ x: -24, y: 2.0, z: 0.5 }, vortex, true) > 5.0);
  assert.equal(computeUpdraftLift({ x: -24, y: 2.0, z: 0.5 }, vortex, false), 0);
  assert.equal(computeUpdraftLift({ x: -10, y: 2.0, z: 0 }, vortex, true), 0);
});

test("Celestial Astrolabe unlocks only when all 3 rings align to 0 mod 4", () => {
  assert.equal(isAstrolabeAligned([0, 2, 0]), false);
  assert.equal(isAstrolabeAligned([4, 0, 8]), true);
});
