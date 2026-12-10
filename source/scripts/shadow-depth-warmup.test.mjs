import assert from "node:assert/strict";
import test from "node:test";
import { createShadowDepthWarmup } from "../shadow-depth-warmup.js";

test("the first frame waits until the depth program is ready", async () => {
  const root = {};
  let scanned = 0, polls = 0, disposed = false;
  const renderer = {
    shadowMap: { enabled: true },
    getContext: () => ({ isContextLost: () => false }),
    createValleyDepthWarmup: () => ({
      *collect(group) {
        assert.equal(group, root);
        scanned++;
        yield;
      },
      poll() { return ++polls >= 2; },
      stats: () => ({ programs: scanned, ready: Number(polls >= 2) }),
      dispose() { disposed = true; },
    }),
  };
  const warmup = createShadowDepthWarmup(renderer, root, {}, {}, true);
  await warmup.beforeFirstFrame();
  assert.equal(scanned, 1);
  assert.equal(warmup.stats().ready, 1);
  assert.equal(warmup.stats().timeout, false);
  warmup.dispose();
  assert.equal(disposed, true);
});

test("the default and unsupported renderer keep immediate startup", async () => {
  const fallback = { shadowMap: { enabled: true } };
  for (const enabled of [false, true]) {
    const warmup = createShadowDepthWarmup(fallback, {}, {}, {}, enabled);
    await warmup.beforeFirstFrame();
    assert.equal(warmup.enabled, false);
    assert.equal(warmup.stats().slices, 0);
    warmup.dispose();
  }
});
