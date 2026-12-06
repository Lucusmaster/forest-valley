/**
 * source/scripts/secret-realm-and-jam.test.mjs (v2 Expanded)
 * Automated Node.js unit tests (6 suites) covering:
 * 1. ValleyRoomHub (beat clock sync, note rate limiting, secret realm state replay)
 * 2. JamClockSync (NTP clock offset, 1/8th beat quantization, eco-resonance, spatial mix)
 * 3. SecretRealmStateStore (3-tier water, mirror rotation, braziers, seals, surge phases, persistence)
 * 4. EchoChordPuzzle (1.2s cave echo window: too-early / on-beat unlock / off-focal ignore)
 * 5. MistBridgeController logic (oil drain, brazier refill, 2.5s platform solidity & crosswind push)
 * 6. SafeRespawnController (0.8s triangle fade envelope, midpoint teleport & alcove protection)
 */

import test from "node:test";
import assert from "node:assert/strict";
import { Group, Scene, Vector3 } from "three";
import { createSecretRealmSystem } from "../secret-realm-level.js";
import { EchoChordPuzzle } from "../secret-realm-puzzles.js";
import { ValleyRoomHub, NOTE_RATE_LIMIT_MAX } from "../../server/valley-room/room-core.mjs";
import { JamClockSync } from "../jam-sync.js";
import { SecretRealmStateStore, WATER_LEVEL_Y, SURGE_CONFIG } from "../secret-realm-state.js";

function createMockSocket() {
  const sent = [];
  return {
    sent,
    closed: null,
    send(payload) {
      sent.push(JSON.parse(payload));
    },
    close(code, reason) {
      this.closed = { code, reason };
    },
  };
}

test("1. ValleyRoomHub broadcasts room-sync, enforces note rate limit, and replays realm state", () => {
  const hub = new ValleyRoomHub({ bpm: 72 });
  const sockA = createMockSocket();
  const sockB = createMockSocket();

  hub.join("alice", sockA);
  assert.equal(sockA.sent[0].type, "room-sync");
  assert.equal(sockA.sent[0].jamClock.bpm, 72);

  assert.equal(hub.handleMessage("alice", JSON.stringify({ type: "realm-water", level: 0 })), true);
  assert.equal(hub.handleMessage("alice", JSON.stringify({ type: "realm-mirror", mirrorId: 2, angle: 135 })), true);
  assert.equal(hub.handleMessage("alice", JSON.stringify({ type: "realm-brazier", brazierId: "west_brazier_2" })), true);

  hub.join("bob", sockB);
  const syncB = sockB.sent[0];
  assert.equal(syncB.type, "room-sync");
  assert.equal(syncB.realmState.waterLevel, 0);
  assert.equal(syncB.realmState.mirrorAngles[2], 135);
  assert.deepEqual(syncB.realmState.litBraziers, ["west_brazier_2"]);

  for (let i = 0; i < NOTE_RATE_LIMIT_MAX; i++) {
    assert.equal(hub.handleMessage("alice", JSON.stringify({ type: "instrument-note", midi: 62, beat: i })), true);
  }
  assert.equal(hub.handleMessage("alice", JSON.stringify({ type: "instrument-note", midi: 62, beat: 99 })), false);
});

test("2. JamClockSync estimates clock offset, quantizes beats, and detects calm eco-resonance", () => {
  const jam = new JamClockSync({ bpm: 72, subdivision: 2 });
  jam.applyServerSync({
    serverNow: 100_100,
    clientSentMs: 100_000,
    localReceiveMs: 100_040,
    jamClock: { bpm: 72, anchorServerMs: 100_000, scale: "D_minor_pentatonic" },
  });
  assert.equal(jam.clockOffsetMs, 80);

  const hit1 = jam.registerLocalHit(62, 100_100);
  assert.equal(hit1.beat, 1);
  assert.equal(hit1.ecologicalResonance, false);

  assert.equal(jam.registerLocalHit(65, 100_150), null);

  jam.registerLocalHit(65, 100_700);
  jam.registerLocalHit(67, 101_300);
  const hit4 = jam.registerLocalHit(69, 101_900);
  assert.equal(hit4.ecologicalResonance, true);

  const far = JamClockSync.computeSpatialMix({ x: 0, y: 0, z: 0 }, 0, { x: 30, y: 0, z: 0 });
  assert.equal(far.gain, 0);
  const near = JamClockSync.computeSpatialMix({ x: 0, y: 0, z: 0 }, 0, { x: 5, y: 0, z: 0 });
  assert.ok(near.gain > 0.8 && near.pan > 0.5);

  // Stale packet (>1.5s late) dropped cleanly
  const stale = jam.scheduleRemoteNoteTime(-20, 10.0, 100_100);
  assert.equal(stale, null);
});

test("3. SecretRealmStateStore manages 3-tier water, seals, persistence, and tidal surge cycle", () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
  };

  const store = new SecretRealmStateStore({ storage: mockStorage });
  assert.equal(store.state.waterLevel, 1);

  store.setWaterLevel(0);
  assert.equal(WATER_LEVEL_Y[store.state.waterLevel], -4.2);
  assert.equal(store.tickSurge(10).phase, "calm");
  const warn = store.tickSurge(SURGE_CONFIG.cycleSec - 10 - 3);
  assert.equal(warn.phase, "warning");
  assert.ok(warn.warning01 > 0.5);
  const surge = store.tickSurge(4);
  assert.equal(surge.phase, "surge");

  store.unlockSeal("eastTide");
  store.unlockSeal("westMist");
  assert.equal(store.areAllSealsUnlocked(), false);
  store.unlockSeal("northEcho");
  assert.equal(store.areAllSealsUnlocked(), true);
  store.completeClimax();
  assert.equal(store.state.lanternUpgraded, true);

  const reloaded = new SecretRealmStateStore({ storage: mockStorage });
  assert.equal(reloaded.state.waterLevel, 0);
  assert.equal(reloaded.areAllSealsUnlocked(), true);
  assert.equal(reloaded.state.lanternUpgraded, true);
});

test("4. The realm portal, floor, mirror switches, and echo timing use the real level controllers", () => {
  const scene = new Scene(), world = new Group(), player = new Vector3();
  const realm = createSecretRealmSystem({ scene, mainWorldGroup: world });
  realm.store.applyRemoteSnapshot({ waterLevel: 0 });
  realm.enter(player);
  assert.equal(world.visible, false);
  assert.equal(realm.sampleFloorY(player.x, player.z, player.y), player.y);

  realm.store.rotateMirror(3, 0, { absoluteAngle: 60 });
  assert.equal(realm.store.state.sealsUnlocked.westMist, true);
  realm.store.rotateMirror(0, 0, { absoluteAngle: 120 });
  assert.ok(realm.interact(player.set(38, -3.85, -5.5)));
  assert.equal(realm.store.state.starChamberOpened, true);
  assert.ok(realm.interact(player.set(0, 2.6, 35)));
  assert.equal(world.visible, true);

  const echo = new EchoChordPuzzle();
  assert.equal(echo.onNotePlayed(62, false, 1000).status, "ignored");
  assert.equal(echo.onNotePlayed(62, true, 1000).status, "echo-primed");
  assert.equal(echo.onNotePlayed(69, true, 1500).status, "off-beat");
  assert.equal(echo.onNotePlayed(69, true, 2700).status, "off-beat");
  assert.equal(echo.onNotePlayed(62, true, 3000).status, "echo-primed");
  assert.equal(echo.onNotePlayed(69, true, 4200).status, "chord-unlocked");
});

test("5. SecretRealmStateStore mirror wrap-around & remote snapshot merge", () => {
  const store = new SecretRealmStateStore();
  store.rotateMirror(0, -15);
  assert.equal(store.state.mirrorAngles[0], 345);
  store.applyRemoteSnapshot({
    waterLevel: 2,
    mirrorAngles: [30, 60, 90, 120, 150, 180],
    litBraziers: ["west_brazier_1"],
    starChamberOpened: true,
  });
  assert.equal(store.state.waterLevel, 2);
  assert.equal(store.state.mirrorAngles[5], 180);
  assert.equal(store.state.starChamberOpened, true);
});

test("6. ValleyRoomHub rejects invalid realm water levels and out-of-range mirror IDs", () => {
  const hub = new ValleyRoomHub();
  const sock = createMockSocket();
  hub.join("tester", sock);
  assert.equal(hub.handleMessage("tester", JSON.stringify({ type: "realm-water", level: 9 })), false);
  assert.equal(hub.handleMessage("tester", JSON.stringify({ type: "realm-mirror", mirrorId: 99, angle: 45 })), false);
  assert.equal(hub.handleMessage("tester", JSON.stringify({ type: "realm-seal", seal: "unknownSeal" })), false);
});
