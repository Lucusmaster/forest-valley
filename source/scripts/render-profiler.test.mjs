import assert from "node:assert/strict";
import test from "node:test";
import { createRenderProfiler } from "../render-profiler.js";

function fixture({ gpu = true } = {}) {
  const extension = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 };
  let time = 0, current, ready = false, disjoint = false;
  const gl = {
    QUERY_RESULT_AVAILABLE: 3,
    QUERY_RESULT: 4,
    getExtension: () => gpu ? extension : null,
    isContextLost: () => false,
    getParameter: () => disjoint,
    createQuery: () => ({}),
    beginQuery(_, query) {
      assert.equal(current, undefined, "GPU timer queries cannot nest");
      current = query;
      query.start = time;
    },
    endQuery() {
      current.ns = (time - current.start) * 1e6;
      current = undefined;
    },
    getQueryParameter: (query, param) => param === gl.QUERY_RESULT_AVAILABLE ? ready : query.ns,
    deleteQuery(query) { query.deleted = true; },
  };
  const info = { render: { calls: 0, triangles: 0 }, programs: [{}, {}] };
  const draw = (ms, triangles) => {
    time += ms;
    info.render.calls++;
    info.render.triangles += triangles;
  };
  const shadowMap = {
    enabled: true,
    autoUpdate: false,
    needsUpdate: true,
    render() {
      if (this.needsUpdate) draw(3, 24);
      this.needsUpdate = false;
    },
  };
  return {
    profile: createRenderProfiler({ getContext: () => gl, shadowMap, info }, () => time),
    draw, shadowMap,
    completeGPU() { ready = true; },
    invalidateGPU() { disjoint = true; },
  };
}

test("profile separates nested shadow work and reads GPU timers only when ready", () => {
  const { profile, draw, shadowMap, completeGPU } = fixture();
  const originalShadowRender = shadowMap.render;
  profile.start({ frames: 1 });
  profile.beginTick();
  const frame = profile.beginFrame(16, false);
  frame.beginPass("main");
  draw(2, 96);
  shadowMap.render([{ shadow: { autoUpdate: true } }], {}, {});
  draw(4, 128);
  frame.endPass();
  frame.beginPass("post");
  draw(1, 1);
  frame.endPass();
  frame.endFrame();
  profile.endTick();

  assert.equal(shadowMap.render, originalShadowRender);
  assert.equal(profile.snapshot().state, "draining");
  assert.equal(profile.snapshot().passes.main.gpuMs, null);
  completeGPU();
  const result = profile.snapshot();
  assert.equal(result.state, "complete");
  assert.equal(result.tickCpuMs.mean, 10);
  assert.equal(result.passes.main.gpuMs.mean, 6);
  assert.equal(result.renderGpuMs.p50, 10);
  assert.equal(result.passes.main.drawCalls.mean, 2);
  assert.equal(result.passes.shadow.gpuMs.mean, 3);
  assert.equal(result.passes.shadow.triangles.mean, 24);
  assert.equal(result.passes.post.gpuMs.mean, 1);
  assert.equal(result.drawCalls.mean, 4);
  assert.equal(result.frames, undefined);
  const [raw] = profile.snapshot({ includeFrames: true }).frames;
  assert.equal(raw.start, 0);
  assert.equal(raw.tickCpuMs, 10);
  assert.deepEqual(raw.passes.shadow, { cpuMs: 3, gpuMs: 3, calls: 1, triangles: 24 });
});

test("disjoint GPU samples are discarded while CPU and draw counters remain usable", () => {
  const { profile, draw, invalidateGPU } = fixture();
  profile.start({ frames: 1 });
  profile.beginFrame(16, true);
  profile.beginPass("gtao");
  draw(3, 1);
  profile.endFrame();
  invalidateGPU();
  const result = profile.snapshot();
  assert.equal(result.state, "complete");
  assert.equal(result.disjointEvents, 1);
  assert.equal(result.realmFramesSampled, 1);
  assert.equal(result.passes.gtao.gpuMs, null);
  assert.equal(result.renderGpuMs, null);
  assert.equal(result.passes.gtao.cpuMs.mean, 3);
});

test("unsupported GPU timer still records CPU passes and respects finite sampling", () => {
  const { profile, shadowMap, draw } = fixture({ gpu: false });
  const originalRender = shadowMap.render;
  profile.start({ frames: 4, sampleEvery: 2 });
  for (let i = 0; i < 4; i++) {
    if (!profile.beginFrame(16, false)) continue;
    profile.beginPass("reflection");
    draw(2, 32);
    profile.endFrame();
  }
  const result = profile.snapshot();
  assert.equal(shadowMap.render, originalRender);
  assert.equal(result.state, "complete");
  assert.equal(result.gpuTimerAvailable, false);
  assert.equal(result.framesSampled, 2);
  assert.equal(result.passes.reflection.gpuMs, null);
  assert.equal(result.renderGpuMs, null);
  assert.equal(result.passes.reflection.cpuMs.mean, 2);
});
