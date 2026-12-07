import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WATER_LEVEL,
  V11_LANDMARKS,
  V11_WALKABLE_RAMPS,
  computeRampSlopeDeg,
  computeCompassHeadingDeg,
  sampleV11CurrentAt,
} from '../secret-realm-v11-blueprint.js';
import { SecretRealmV11Engine } from '../secret-realm-v11-engine.js';

test('1. All lakebed exit ramps are strictly <25° walkable slope (zero lakebed soft-locks)', () => {
  for (const ramp of V11_WALKABLE_RAMPS) {
    const deg = computeRampSlopeDeg(ramp);
    assert.ok(deg < 25, `Ramp ${ramp.id} is too steep: ${deg}°`);
  }
});

test('2. Compass heading & visible currents match exact cardinal world axes', () => {
  assert.equal(Math.round(computeCompassHeadingDeg(0, -1)), 0);   // North
  assert.equal(Math.round(computeCompassHeadingDeg(1, 0)), 90);   // East
  assert.equal(Math.round(computeCompassHeadingDeg(0, 1)), 180);  // South
  assert.equal(Math.round(computeCompassHeadingDeg(-1, 0)), 270); // West

  const s2e = sampleV11CurrentAt(13, 14, { waterLevel: WATER_LEVEL.MID });
  assert.equal(s2e.activeChannelId, 'south-to-east');
  assert.ok(s2e.vx > 0 && s2e.vz < 0, 'South->East current flows toward (+X, -Z)');
});

test('3. Full End-to-End Automated First-Person Playthrough Bot (Zero Backtrack, Zero Soft-Lock)', () => {
  const engine = new SecretRealmV11Engine();
  let player = { ...V11_LANDMARKS.southEntry };
  let totalTravelMeters = 0;

  const moveTo = (target) => {
    totalTravelMeters += Math.hypot(target.x - player.x, target.z - player.z);
    player = { x: target.x, y: target.y, z: target.z };
  };

  // ACT 1: South Entry -> East Sluice -> LOW water -> East Core -> Ramp back to East Sluice
  assert.equal(engine.getActiveObjective().targetId, 'eastSluice');
  moveTo(V11_LANDMARKS.eastSluice);
  assert.equal(engine.setWaterLevel(WATER_LEVEL.LOW, player).ok, true);

  moveTo(V11_LANDMARKS.eastCore);
  assert.equal(engine.pickupTideCore(player).ok, true);

  moveTo(V11_LANDMARKS.eastSluice);
  const eastUnlock = engine.installTideCore(player);
  assert.equal(eastUnlock.ok, true);
  assert.equal(engine.remoteTideUnlocked, true);

  // ACT 2: Walk straight to West Submerged Prism (still LOW water, ZERO backtrack!)
  assert.equal(engine.getActiveObjective().targetId, 'westPrism');
  moveTo(V11_LANDMARKS.westPrism);
  assert.equal(engine.alignWestSubPrism(player).ok, true);

  // Step 4m onto West Mirror Raft, press [Q] ON THE RAFT -> Hydraulic Elevator lifts to HIGH!
  moveTo(V11_LANDMARKS.westRaft);
  const highRes = engine.setWaterLevel(WATER_LEVEL.HIGH, player, { viaRemoteKey: true });
  assert.equal(highRes.ok, true);
  assert.ok(highRes.westRaftY > 3.2, `Expected raft lifted to >3.2m, got ${highRes.westRaftY}`);
  player.y = highRes.westRaftY;

  const westUnlock = engine.alignWestRaftMirror(player);
  assert.equal(westUnlock.ok, true);
  assert.equal(engine.northBeamEnergized, true);

  // ACT 3: Press [Q] right on the raft to settle to MID mirror-lake -> Glide North!
  assert.equal(engine.setWaterLevel(WATER_LEVEL.MID, player, { viaRemoteKey: true }).ok, true);
  moveTo(V11_LANDMARKS.northEcho);

  assert.equal(engine.triggerNorthEcho(player, 1000).status, 'echo-primed');
  const northUnlock = engine.triggerNorthEcho(player, 2180);
  assert.equal(northUnlock.ok, true);
  assert.equal(northUnlock.sealUnlocked, 'north');

  // FINALE: Walk to Central Star Tower -> Climb Spiral Stairs -> Touch Star Core!
  assert.equal(engine.getActiveObjective().targetId, 'centerTower');
  moveTo(V11_LANDMARKS.towerApex);
  const win = engine.touchTowerStarCore(player);
  assert.equal(win.ok, true);
  assert.equal(win.victory, true);

  // Verify compact zero-backtrack loop (~179.3m vs ~340m+ with old single-sluice backtracking)
  assert.ok(
    totalTravelMeters < 190,
    `Expected compact zero-backtrack playthrough (<190m), got ${totalTravelMeters.toFixed(1)}m`
  );
});
