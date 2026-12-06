/**
 * source/scripts/perf-level3.test.mjs
 * Automated unit tests for SmartIdleFramePacer thermal/battery saving & instant wakeup.
 */

import test from "node:test";
import assert from "node:assert/strict";

class SmartIdleFramePacer {
  constructor({ idleAfterSec = 4.0, idleIntervalMs = 33.3 } = {}) {
    this.idleAfterSec = idleAfterSec;
    this.idleIntervalMs = idleIntervalMs;
    this.lastInputMs = 0;
    this.lastRenderMs = 0;
    this.tabHidden = false;
  }
  markActivity(nowMs) { this.lastInputMs = nowMs; }
  setTabHidden(hidden) { this.tabHidden = Boolean(hidden); }
  shouldRenderFrame(nowMs) {
    if (this.tabHidden) return false;
    const isIdle = (nowMs - this.lastInputMs) >= this.idleAfterSec * 1000;
    if (!isIdle) {
      this.lastRenderMs = nowMs;
      return true;
    }
    if (nowMs - this.lastRenderMs >= this.idleIntervalMs) {
      this.lastRenderMs = nowMs;
      return true;
    }
    return false;
  }
}

test("SmartIdleFramePacer pauses when hidden, throttles only when completely idle, and wakes instantly on input", () => {
  const pacer = new SmartIdleFramePacer({ idleAfterSec: 4.0, idleIntervalMs: 33.3 });
  pacer.markActivity(1000);

  // Active play -> full frame rate
  assert.equal(pacer.shouldRenderFrame(1016), true);
  assert.equal(pacer.shouldRenderFrame(1032), true);

  // Tab hidden -> zero GPU drain
  pacer.setTabHidden(true);
  assert.equal(pacer.shouldRenderFrame(1048), false);
  pacer.setTabHidden(false);

  // Idle after 4 seconds -> renders at 30Hz (skips 16ms frame, renders at +34ms)
  assert.equal(pacer.shouldRenderFrame(5100), true);
  assert.equal(pacer.shouldRenderFrame(5116), false);
  assert.equal(pacer.shouldRenderFrame(5135), true);

  // Instant wakeup to full 60Hz on user input
  pacer.markActivity(5140);
  assert.equal(pacer.shouldRenderFrame(5150), true);
});
