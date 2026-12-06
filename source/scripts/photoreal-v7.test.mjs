/**
 * source/scripts/photoreal-v7.test.mjs
 * Automated unit tests for V7 photogrammetry & GTAO distance falloff helpers.
 */

import test from "node:test";
import assert from "node:assert/strict";

function computeGtaoDistanceFade(linearDepth, startFade = 38, endFade = 62) {
  if (linearDepth <= startFade) return 1;
  if (linearDepth >= endFade) return 0;
  const t = (linearDepth - startFade) / (endFade - startFade);
  return 1 - (t * t * (3 - 2 * t));
}

test("GTAO contact shadow fade stays 1.0 in near/midground and fades cleanly to 0 before sky", () => {
  assert.equal(computeGtaoDistanceFade(5), 1);
  assert.equal(computeGtaoDistanceFade(38), 1);
  const mid = computeGtaoDistanceFade(50);
  assert.ok(mid > 0.4 && mid < 0.6);
  assert.equal(computeGtaoDistanceFade(65), 0);
});
