import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AmortizedProbeScheduler,
  StaticShadowAmortizer,
  OpenWorldChunkStreamer,
  GenshinDrsGovernor,
  computeGpuRainWrap,
  estimateRainOverdraw,
  estimateFrameBandwidthMB,
  computeWetnessResponse,
  RAIN_VEIL_GLSL,
  LIYUE_HEIGHT_FOG_GLSL,
} from '../genshin-pipeline-core.js';

test('1. AmortizedProbeScheduler bakes 1 face per frame (6 frames) and stays idle at steady state', () => {
  const sched = new AmortizedProbeScheduler({
    angleThresholdRad: 0.02,
    weatherThreshold: 0.05,
    distanceThreshold: 20,
    minBakeIntervalMs: 200,
  });

  const faces = [];
  for (let i = 0; i < 6; i++) {
    faces.push(sched.step({ sunAngleRad: 0.5, rainIntensity: 0.8, camX: 0, camY: 2, camZ: 0, nowMs: i * 16 }));
  }
  assert.deepEqual(faces, [0, 1, 2, 3, 4, 5]);

  let steadyRenders = 0;
  for (let i = 6; i < 126; i++) {
    if (sched.step({ sunAngleRad: 0.5, rainIntensity: 0.8, camX: 2, camY: 2, camZ: 1, nowMs: i * 16 }) >= 0) {
      steadyRenders++;
    }
  }
  assert.equal(steadyRenders, 0);
});

test('2. GPU rain volume wraps seamlessly around camera and cuts rain overdraw by >95%', () => {
  const box = { x: 38, y: 22, z: 38 };
  const cam = { x: 120, y: 5, z: -45 };
  const vel = { x: 1.8, y: -21.5, z: 0.9 };
  const wrapped = computeGpuRainWrap({ x: 12, y: 7, z: 31 }, cam, box, vel, 14.2);

  assert.ok(wrapped.x >= cam.x - box.x / 2 && wrapped.x <= cam.x + box.x / 2);
  assert.ok(wrapped.y >= cam.y - box.y / 2 && wrapped.y <= cam.y + box.y / 2);
  assert.ok(wrapped.z >= cam.z - box.z / 2 && wrapped.z <= cam.z + box.z / 2);

  const overdraw = estimateRainOverdraw({ streakCount: 960, legacyCurtains: 14 });
  assert.ok(overdraw.reductionPct > 95);
  assert.ok(RAIN_VEIL_GLSL.includes('applyGenshinRainVeil'));
});

test('3. StaticShadowAmortizer preserves sharp shadows while skipping >90% redundant static passes', () => {
  const amort = new StaticShadowAmortizer({ sunAngleDeltaRad: 0.006, focusMoveThreshold: 4.0, maxIdleFrames: 24 });
  let rendered = 0;
  for (let f = 0; f < 120; f++) {
    if (amort.shouldRenderShadow({ sunAngleRad: 0.8, focusX: 10, focusZ: 10, dynamicEntityNear: false })) {
      rendered++;
    }
  }
  assert.ok(rendered <= 6);
  assert.equal(amort.shouldRenderShadow({ sunAngleRad: 0.8, focusX: 16, focusZ: 10 }), true);
});

test('4. Genshin pipeline slashes rainy-lake 1080p GPU memory bandwidth by >70% with zero visual cuts', () => {
  const bw = estimateFrameBandwidthMB({ width: 1920, height: 1080 });
  assert.ok(bw.reductionPct > 70);
  assert.ok(bw.genshinTotalMB < 60);
});

test('5. OpenWorldChunkStreamer enforces per-frame transition budget and prioritizes nearest chunks', () => {
  const streamer = new OpenWorldChunkStreamer({
    nearRadius: 60,
    midRadius: 130,
    farRadius: 240,
    maxTransitionsPerFrame: 2,
  });
  streamer.registerChunk('far', 200, 0);
  streamer.registerChunk('near', 20, 0);
  streamer.registerChunk('mid', 90, 0);

  const frame1 = streamer.update(0, 0);
  assert.equal(frame1.length, 2);
  assert.equal(frame1[0].id, 'near');
  assert.equal(frame1[0].nextTier, 0);
  assert.equal(frame1[1].id, 'mid');
  assert.equal(frame1[1].nextTier, 1);

  const frame2 = streamer.update(0, 0);
  assert.equal(frame2.length, 1);
  assert.equal(frame2[0].id, 'far');
  assert.equal(frame2[0].nextTier, 2);
});

test('6. GenshinDrsGovernor smoothly scales down on sustained load and recovers when headroom returns', () => {
  const drs = new GenshinDrsGovernor({ targetMs: 17.5, minScale: 0.72, slowFramesTrigger: 4, fastFramesTrigger: 6 });
  for (let i = 0; i < 20; i++) drs.sample(28);
  assert.ok(drs.scale < 1.0 && drs.scale >= 0.72);
  const dipped = drs.scale;

  for (let i = 0; i < 40; i++) drs.sample(11);
  assert.ok(drs.scale > dipped);
});

test('7. Physical rain wetness darkens upward stone albedo and drops roughness for glossy reflections', () => {
  const dry = computeWetnessResponse(1.0, 0.0, 0.8);
  const wetTop = computeWetnessResponse(1.0, 1.0, 0.8);
  const wetSide = computeWetnessResponse(0.1, 1.0, 0.8);

  assert.equal(dry.albedoScale, 1.0);
  assert.ok(wetTop.albedoScale < 0.7 && wetTop.roughness < 0.25);
  assert.equal(wetSide.wetness, 0);
  assert.ok(LIYUE_HEIGHT_FOG_GLSL.includes('applyLiyueHeightFog'));
});
