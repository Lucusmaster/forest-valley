import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  TRAVELER_BUDGETS,
  TRAVELER_HOOD_TOP_HEIGHT,
  TRAVELER_PALETTE_IDS,
  TRAVELER_PALETTES,
  TRAVELER_SITTING_EYE_HEIGHT,
  TRAVELER_STANDING_EYE_HEIGHT,
  TRAVELER_TRIM_COUNT,
  createTravelerAvatar,
  disposeTravelerAvatarCache,
  measureAvatarMetrics,
  paletteForPlayerId,
  trimForPlayerId,
} from "../traveler-avatar.js";

test("6 palettes and deterministic playerId mapping with explicit override precedence", () => {
  assert.equal(TRAVELER_PALETTE_IDS.length, 6);
  const p1 = paletteForPlayerId("user-alpha-01");
  const p2 = paletteForPlayerId("user-alpha-01");
  assert.equal(p1, p2);
  assert.ok(Object.hasOwn(TRAVELER_PALETTES, p1));

  const t1 = trimForPlayerId("user-alpha-01");
  assert.ok(Number.isInteger(t1) && t1 >= 0 && t1 < TRAVELER_TRIM_COUNT);

  const explicit = createTravelerAvatar({ playerId: "user-alpha-01", palette: "moonlake", trimStyle: 2 });
  assert.equal(explicit.paletteId, "moonlake");
  assert.equal(explicit.trimStyle, 2);

  explicit.setPalette("amber");
  assert.equal(explicit.paletteId, "amber");

  // Unknown palette id is ignored safely.
  explicit.setPalette("non-existent");
  assert.equal(explicit.paletteId, "amber");

  explicit.dispose();
  disposeTravelerAvatarCache();
});

test("eye height, hood top height, and sitting eye height match valley camera conventions", () => {
  const avatar = createTravelerAvatar({ palette: "pine", reducedMotion: true });
  assert.ok(Math.abs(avatar.getEyeWorldY() - TRAVELER_STANDING_EYE_HEIGHT) < 0.01);
  assert.ok(Math.abs(avatar.getHoodTopWorldY() - TRAVELER_HOOD_TOP_HEIGHT) < 0.02);

  // Transition smoothly into sit pose.
  for (let i = 0; i < 60; i++) {
    avatar.update(1 / 30, { pose: "sit", speed: 0, grounded: true, lampScale: 1.0 });
  }
  assert.ok(Math.abs(avatar.getEyeWorldY() - TRAVELER_SITTING_EYE_HEIGHT) < 0.02);

  // Sitting cloak hem must stay above ground (y >= 0).
  const cloak = avatar.root.getObjectByName("traveler-cloak");
  assert.ok(cloak.position.y >= 0, `expected cloak.position.y >= 0, got ${cloak.position.y}`);

  avatar.dispose();
  disposeTravelerAvatarCache();
});

test("draw call and triangle budgets hold at peak for both standard and performance tiers", () => {
  for (const tier of ["standard", "performance"]) {
    const budget = TRAVELER_BUDGETS[tier];
    for (let trimStyle = 0; trimStyle < TRAVELER_TRIM_COUNT; trimStyle++) {
      const avatar = createTravelerAvatar({ palette: "dusk", trimStyle, tier });
      avatar.triggerChime();
      avatar.update(0.2, { pose: "walk", speed: 2.8, grounded: true, lampScale: 1.75 });
      const live = measureAvatarMetrics(avatar.root);

      assert.ok(
        live.peakDrawCalls <= budget.maxDrawCalls,
        `${tier} trim ${trimStyle} peakDrawCalls ${live.peakDrawCalls} > ${budget.maxDrawCalls}`,
      );
      assert.ok(
        live.visibleDrawCalls <= budget.maxDrawCalls,
        `${tier} trim ${trimStyle} visibleDrawCalls ${live.visibleDrawCalls} > ${budget.maxDrawCalls}`,
      );
      assert.ok(
        live.peakTriangles <= budget.maxTriangles,
        `${tier} trim ${trimStyle} peakTriangles ${live.peakTriangles} > ${budget.maxTriangles}`,
      );

      // No PointLights and no dynamic shadows in v1.
      let pointLights = 0;
      let shadowCasters = 0;
      avatar.root.traverse(obj => {
        if (obj.isPointLight) pointLights += 1;
        if (obj.isMesh && obj.castShadow) shadowCasters += 1;
      });
      assert.equal(pointLights, 0);
      assert.equal(shadowCasters, 0);

      avatar.dispose();
    }
  }
  disposeTravelerAvatarCache();
});

test("chime/wave work while sitting, grounded=false stops stride, and reducedMotion suppresses oscillation and ring", () => {
  const avatar = createTravelerAvatar({ palette: "tea", tier: "standard", reducedMotion: false });
  const arm = avatar.root.getObjectByName("traveler-lantern-arm");
  const ring = avatar.root.getObjectByName("traveler-chime-ring");
  const body = avatar.root.getObjectByName("traveler-body");
  const paper = avatar.root.getObjectByName("traveler-lantern-paper");

  // Sit and trigger chime -> lantern raises and ring becomes visible.
  for (let i = 0; i < 40; i++) avatar.update(0.05, { pose: "sit", speed: 0, lampScale: 0.2 });
  const restArmX = arm.rotation.x;
  avatar.triggerChime();
  for (let i = 0; i < 5; i++) avatar.update(0.08, { pose: "sit", speed: 0, lampScale: 1.75 });
  assert.ok(arm.rotation.x > restArmX + 0.25, "chime should raise lantern arm while sitting");
  assert.equal(ring.visible, true, "chime ring should be visible on standard tier");
  assert.ok(paper.material.emissiveIntensity > 1.0, "starlight lampScale should raise lantern emissive");

  // Runtime reducedMotion override suppresses chime ring and body bob/sway.
  avatar.update(0.1, { pose: "walk", speed: 3.0, grounded: true, reducedMotion: true });
  assert.equal(ring.visible, false, "reducedMotion should disable chime ripple ring");
  assert.equal(body.position.y, 0, "reducedMotion should disable body bob/breath");
  assert.equal(body.rotation.z, 0, "reducedMotion should disable walk sway");

  // Airborne stops walking stride even with speed > 0 (on a standing avatar).
  const airAvatar = createTravelerAvatar({ palette: "pine", tier: "standard", reducedMotion: false });
  const boots = airAvatar.root.getObjectByName("traveler-boots");
  const m0 = new T.Matrix4();
  const m1 = new T.Matrix4();
  airAvatar.update(0.1, { pose: "walk", speed: 3.0, grounded: false, reducedMotion: false });
  boots.getMatrixAt(0, m0);
  airAvatar.update(0.1, { pose: "walk", speed: 3.0, grounded: false, reducedMotion: false });
  boots.getMatrixAt(0, m1);
  const p0 = new T.Vector3().setFromMatrixPosition(m0);
  const p1 = new T.Vector3().setFromMatrixPosition(m1);
  assert.ok(Math.abs(p0.z - p1.z) < 0.001, "airborne boots should not advance walking stride");

  airAvatar.dispose();
  avatar.dispose();
  disposeTravelerAvatarCache();
});

test("dispose is idempotent and shared cache is preserved while another instance is active", () => {
  const scene = new T.Scene();
  const a = createTravelerAvatar({ palette: "amber", tier: "standard" });
  const b = createTravelerAvatar({ palette: "maple", tier: "standard" });
  scene.add(a.root, b.root);

  a.dispose();
  a.dispose(); // idempotent
  assert.equal(a.root.parent, null);

  // Cache must not dispose standard geometries while b is still alive.
  const skipped = disposeTravelerAvatarCache("standard");
  assert.equal(skipped, 0);

  // b must still update cleanly.
  b.update(0.05, { pose: "walk", speed: 2.0, grounded: true, lampScale: 0.8 });
  b.dispose();

  const cleared = disposeTravelerAvatarCache("standard");
  assert.ok(cleared >= 1);
});
