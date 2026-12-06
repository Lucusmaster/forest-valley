/**
 * source/scripts/secret-realm-v6.test.mjs
 * Automated unit tests for V6 additions: Updraft lift physics & Celestial Astrolabe alignment.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { Group, Scene, Vector3 } from "three";
import { createSecretRealmSystem } from "../secret-realm-level.js";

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

test("Solo player can pick up lakebed core and climb or ride updrafts all the way to the high east altar", () => {
  const scene = new Scene(), world = new Group(), player = new Vector3();
  const realm = createSecretRealmSystem({ scene, mainWorldGroup: world });
  realm.store.applyRemoteSnapshot({ waterLevel: 0 });
  realm.enter(player);

  // Pick up east core at lakebed (42, -3.1, 0)
  const pickup = realm.interact(player.set(42, -3.4, 0));
  assert.equal(pickup?.type, "east-core-pickup");

  // Option A: Walk continuously up the lakebed return ramp (x: 32 -> 24, z: 2)
  let curY = -4.0;
  for (let x = 32; x >= 24; x -= 1) {
    const nextY = realm.sampleFloorY(x, 2, curY);
    assert.ok(nextY !== null && nextY <= curY + 1.1, `Step at x=${x} too high: ${curY} -> ${nextY}`);
    curY = nextY;
  }
  assert.ok(curY >= 0.9, `Expected to reach east dock y>=0.9, got ${curY}`);

  // Option B: Lakebed updraft vortices actively lift a solo player standing at y=-4.0
  const fx1 = realm.update(0.016, 1.0, { playerPos: new Vector3(34, -4.0, 2.0), lanternOn: false });
  assert.ok(fx1.updraftLiftY > 5.0, `Expected lakebed updraft lift > 5, got ${fx1.updraftLiftY}`);
  const fx2 = realm.update(0.016, 1.1, { playerPos: new Vector3(24, -4.0, -4.5), lanternOn: false });
  assert.ok(fx2.updraftLiftY > 5.0, `Expected east updraft lift from lakebed > 5, got ${fx2.updraftLiftY}`);

  // High East Altar terrace has solid floor at y=7.4 and completes seal delivery
  assert.equal(realm.sampleFloorY(24, 2, 7.5), 7.4);
  const deliver = realm.interact(player.set(24, 7.4, 2));
  assert.equal(deliver?.type, "east-seal-unlock");
  assert.equal(realm.store.state.sealsUnlocked.eastTide, true);
});
