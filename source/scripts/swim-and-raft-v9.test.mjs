/**
 * source/scripts/swim-and-raft-v9.test.mjs
 * Automated unit tests for natural water buoyancy, free swimming, and steerable Spirit Rafts.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { WaterSwimController } from "../water-swim-controller.js";
import { SpiritRaftController } from "../spirit-raft-controller.js";

test("WaterSwimController naturally floats player to surface equilibrium without sinking to bottom", () => {
  const swim = new WaterSwimController();
  let feetY = -2.2; // Dropped deep underwater (waterSurfaceY = 0, floorY = -4.0)
  let vy = -3.0;
  let grounded = false;

  for (let i = 0; i < 120; i++) {
    const res = swim.step({
      dt: 1 / 60,
      feetY,
      verticalSpeed: vy,
      grounded,
      floorY: -4.0,
      waterSurfaceY: 0.0,
      timeSec: i / 60,
    });
    feetY = res.feetY;
    vy = res.verticalSpeed;
    grounded = res.grounded;
  }

  assert.equal(swim.swimming, true);
  // Naturally settles near target draft (-1.05m ± 0.15m), keeping eyes cleanly above water surface!
  assert.ok(feetY > -1.25 && feetY < -0.85, `Expected floating equilibrium near -1.05, got ${feetY}`);
});

test("WaterSwimController Spacebar vaults player upward out of water", () => {
  const swim = new WaterSwimController();
  swim.swimming = true;
  const res = swim.step({
    dt: 1 / 60,
    feetY: -1.05,
    verticalSpeed: 0,
    grounded: false,
    floorY: -4.0,
    waterSurfaceY: 0.0,
    jumpPressed: true,
    timeSec: 0,
  });
  assert.ok(res.verticalSpeed > 4.5, `Expected upward vault impulse, got ${res.verticalSpeed}`);
});

test("SpiritRaftController lets player board, sail with WASD, and rise vertically with water level", () => {
  const mockRaft = { position: { x: 20, y: 0, z: 4, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { y: 0 }, userData: { minFloorY: -3.8 } };
  const ctrl = new SpiritRaftController([mockRaft]);

  const board = ctrl.toggleBoard(20.5, 0.2, 4.2);
  assert.equal(board.action, "board");
  assert.equal(ctrl.isPiloting(), true);

  // Sail forward in Mid Water (Y=0)
  let rider;
  for (let i = 0; i < 30; i++) {
    rider = ctrl.update(1 / 60, i / 60, 0.0, { forward: 1, turn: 0 });
  }
  assert.ok(rider.z > 5.0, `Expected raft to sail forward along +Z, got z=${rider.z}`);

  // Raise global water to High Water (Y=6.5) -> raft lifts player smoothly up to +6.9m!
  const highRider = ctrl.update(1 / 60, 1.0, 6.5, { forward: 0, turn: 0 });
  assert.ok(highRider.y > 6.7, `Expected raft to lift rider to High Water deck, got y=${highRider.y}`);
});
