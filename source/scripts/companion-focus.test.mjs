import test from "node:test";
import assert from "node:assert/strict";
import { evaluateFocusShot, focusReels, restCameraDrift } from "../companion-focus.js";

test("campfire and lakeside reels provide 5 distinct curated shots with smooth dissolve boundaries", () => {
  for (const preset of ["campfire", "lakeside"]) {
    assert.equal(focusReels[preset].length, 5);
    const s0 = evaluateFocusShot(preset, 0.2, 0, false);
    const s1 = evaluateFocusShot(preset, 26, 0, false);
    const s2 = evaluateFocusShot(preset, 50, 0, false);
    assert.equal(s0.shotIndex, 0);
    assert.equal(s1.shotIndex, 1);
    assert.equal(s2.shotIndex, 2);
    assert.notEqual(s0.shotName, s1.shotName);
    assert.equal(s0.fadeOpacity, 0, "first frame of session does not fade-out");

    // Near cut boundary (23.8s of 24s shot), dissolve veil should rise smoothly
    const preCut = evaluateFocusShot(preset, 23.8, 0, false);
    assert.ok(preCut.fadeOpacity > 0.3, `expected dissolve before cut, got ${preCut.fadeOpacity}`);
    const midShot = evaluateFocusShot(preset, 12.0, 0, false);
    assert.equal(midShot.fadeOpacity, 0, "mid-shot should be completely clear");
  }
});

test("manual shotOffset cycles cleanly and reducedMotion freezes shot progression", () => {
  const manual = evaluateFocusShot("campfire", 3.0, 2, false);
  assert.equal(manual.shotIndex, 2);

  const reduced = evaluateFocusShot("campfire", 60.0, 0, true);
  assert.equal(reduced.shotIndex, 0);
  assert.equal(reduced.t, 0);
  assert.equal(reduced.fadeOpacity, 0);
});

test("restCameraDrift stays zero when idle<=0 or reducedMotion, and ramps gently during rest", () => {
  assert.deepEqual(restCameraDrift(0, false), { yaw: 0, pitch: 0, fovDelta: 0 });
  assert.deepEqual(restCameraDrift(12, true), { yaw: 0, pitch: 0, fovDelta: 0 });
  const active = restCameraDrift(8, false);
  assert.ok(Math.abs(active.yaw) <= 0.17);
  assert.ok(active.fovDelta < 0 && active.fovDelta >= -4.6);
});
