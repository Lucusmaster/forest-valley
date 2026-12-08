import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from "three";
import { ThirdPersonCameraController, createSceneCameraRaycast } from "../third-person-camera.js";
import { createInteractions } from "../interactions.js";
import { trailMoments } from "../terrain.js";
import { AvatarRegistry } from "../avatar-registry.js";

test("E interactable and F pickup resolve and trigger independently when overlapping", () => {
  const registry = createInteractions();
  const chime = trailMoments.chime;
  let chimeTriggered = 0;
  let syncedPickups = 0;
  let discovered = [];

  // Place a forage pickup directly at the bamboo chime coordinates so they overlap completely
  const overlappingPickup = {
    id: "overlap-pinecone",
    material: "pinecone",
    x: chime.x,
    z: chime.z,
  };

  // Player stands 1.4m south of the chime, facing north (yaw = 0 => forward = (0, -1))
  const ctx = {
    x: chime.x,
    z: chime.z + 1.4,
    feetY: 0,
    yaw: 0,
    pitch: 0,
    time: 10,
    grounded: true,
    sitting: false,
    listening: false,
    inEchoCave: false,
    momentAt: { dew: -10, chime: -10 },
    fishing: { phase: "idle", spot: null },
    save: {
      data: {
        inventory: { pickedIds: [], materials: {}, crafted: [] },
        zoneProgress: { litMushrooms: [] },
        camp: { hanging: "none" },
        rituals: { keptLanterns: [] },
        music: { unlockedInstruments: ["kalimba"], unlockedSheets: [] },
        quests: {},
      },
      schedule() {},
    },
    scene: {
      getAtmosphere: () => ({ id: "day" }),
      forageCamp: {
        points: [overlappingPickup],
        syncPickups() { syncedPickups++; },
        teapotVisible: () => false,
      },
      moment(id) { if (id === "chime") chimeTriggered++; },
      residentList: [],
    },
    audio: {
      touch() {},
      playNote() {},
    },
    record() {},
    showDiscovery(title, note) { discovered.push({ title, note }); },
  };

  const interactTarget = registry.resolveInteractable(ctx);
  const pickupTarget = registry.resolvePickup(ctx);

  assert.ok(interactTarget, "expected interactable target (chime)");
  assert.equal(interactTarget.id, "chime");
  assert.equal(interactTarget.kind, "interact");

  assert.ok(pickupTarget, "expected pickup target (forage)");
  assert.equal(pickupTarget.id, "forage-overlap-pinecone");
  assert.equal(pickupTarget.kind, "pickup");
  assert.match(pickupTarget.label, /^拾取 /);

  // Triggering [E] interact only triggers the chime and does NOT consume the overlapping pickup
  interactTarget.run(ctx);
  assert.equal(chimeTriggered, 1);
  assert.equal(ctx.save.data.inventory.pickedIds.length, 0);
  assert.ok(registry.resolvePickup(ctx), "pickup must remain available after E interact");

  // Triggering [F] pickup collects the item into inventory without re-triggering the chime
  pickupTarget.run(ctx);
  assert.equal(chimeTriggered, 1);
  assert.deepEqual(ctx.save.data.inventory.pickedIds, ["overlap-pinecone"]);
  assert.equal(ctx.save.data.inventory.materials.pinecone, 1);
  assert.equal(syncedPickups, 1);
  assert.equal(registry.resolvePickup(ctx), null, "pickup slot clears once collected");
  assert.equal(registry.resolveInteractable(ctx)?.id, "chime", "interactable remains active after pickup");
});

test("V toggle and mouse wheel zoom synchronize avatar first-person visibility", () => {
  const observedModes = [];
  const registry = new AvatarRegistry();
  registry.registerAvatarModel("mock-xiandeng", () => ({
    root: new Group(),
    update() {},
    setAppearance() {},
    setLitState() {},
    setFirstPersonVisibility(mode) { observedModes.push(mode); },
    triggerChime() {},
    triggerWave() {},
    triggerCall() {},
    getHeadAnchor(t) { return t; },
    dispose() {},
  }));
  const avatar = registry.create({ modelId: "mock-xiandeng" });
  const camera = new ThirdPersonCameraController({ initialMode: "first-person" });
  const syncAvatar = () => avatar.setFirstPerson(camera.isFirstPerson());

  // Start in first-person
  syncAvatar();
  assert.equal(avatar.visibilityMode, "first-person-lower");

  // Press V -> third-person
  assert.equal(camera.toggleMode(), "third-person");
  syncAvatar();
  assert.equal(avatar.visibilityMode, "world");

  // Wheel zoom out stays clamped within [2.2, 5.5]
  for (let i = 0; i < 20; i++) camera.adjustZoom(120);
  assert.equal(camera.mode, "third-person");
  assert.ok(camera.targetDistance <= 5.5 && camera.targetDistance >= 5.49);

  // Wheel zoom in below 1.2m automatically returns to first-person and hides head
  let modeChangedToFp = false;
  for (let i = 0; i < 25; i++) {
    const res = camera.adjustZoom(-120);
    if (res.modeChanged && res.mode === "first-person") {
      modeChangedToFp = true;
      break;
    }
  }
  assert.equal(modeChangedToFp, true, "zooming in below 1.2m should switch to first-person");
  syncAvatar();
  assert.equal(avatar.visibilityMode, "first-person-lower");

  // Wheel zoom out from first-person switches back to third-person and restores full head/hair
  const zoomOutRes = camera.adjustZoom(120);
  assert.equal(zoomOutRes.modeChanged, true);
  assert.equal(zoomOutRes.mode, "third-person");
  assert.ok(camera.targetDistance >= 2.2 && camera.targetDistance <= 5.5);
  syncAvatar();
  assert.equal(avatar.visibilityMode, "world");

  // Verify avatar yaw slerps smoothly toward movement direction in third-person
  const startYaw = camera.updateAvatarYaw({ cameraYaw: 0, moveDx: 0, moveDz: 0, dt: 0.016 });
  const stepYaw = camera.updateAvatarYaw({ cameraYaw: 0, moveDx: 1, moveDz: 0, dt: 0.05 });
  assert.ok(Math.abs(stepYaw - startYaw) > 0.05, "avatarYaw should rotate smoothly toward movement direction");
  assert.ok(Math.abs(stepYaw - (-Math.PI / 2)) < Math.abs(startYaw - (-Math.PI / 2)), "avatarYaw moves closer to +X direction");
  assert.ok(observedModes.includes("first-person-lower") && observedModes.includes("world"));
});

test("third-person camera pulls in smoothly when raycast hits wall/pillar and clamps above terrain", () => {
  const scene = new Scene();
  // Place a solid wooden corridor pillar 1.6m behind the player along +Z
  const pillar = new Mesh(
    new BoxGeometry(0.6, 4.0, 0.4),
    new MeshStandardMaterial({ color: 0x6b4c35 }),
  );
  pillar.position.set(0.15, 1.5, 1.8);
  pillar.updateMatrixWorld(true);
  scene.add(pillar);

  // Add an excluded avatar mesh right at the player to verify it is ignored
  const avatarGroup = new Group();
  avatarGroup.userData.isAvatar = true;
  const body = new Mesh(new BoxGeometry(0.5, 1.6, 0.5), new MeshStandardMaterial());
  body.position.set(0, 0.8, 0);
  avatarGroup.add(body);
  avatarGroup.updateMatrixWorld(true);
  scene.add(avatarGroup);

  const raycast = createSceneCameraRaycast(scene, () => [avatarGroup]);
  const camera = new ThirdPersonCameraController({
    initialMode: "third-person",
    initialDistance: 4.0,
  });

  // Compute pose facing north (yaw = 0 => camera desires +Z behind player)
  const blocked = camera.computePose({
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    yaw: 0,
    pitch: 0,
    dt: 0.016,
    raycast,
    terrainHeight: () => 0,
  });

  assert.equal(blocked.hitObstacle, true, "raycast should hit corridor pillar behind player");
  assert.ok(blocked.safeDistance < 1.8, `safeDistance (${blocked.safeDistance}) should pull in front of pillar`);
  assert.ok(blocked.distance < 2.0, `current camera distance (${blocked.distance}) should immediately tighten to prevent wall clipping`);
  assert.ok(Math.abs(blocked.anchor.y - 1.35) < 1e-6, "camera anchor should be at playerPos + (0, 1.35, 0)");

  // Move pillar away and verify damped smooth pull-out back toward targetDistance (4.0m)
  pillar.visible = false;
  let distAfterClear = blocked.distance;
  for (let i = 0; i < 60; i++) {
    const cleared = camera.computePose({
      playerX: 0,
      playerY: 0,
      playerZ: 0,
      yaw: 0,
      pitch: 0,
      dt: 0.016,
      raycast,
      terrainHeight: () => 0,
    });
    assert.equal(cleared.hitObstacle, false);
    distAfterClear = cleared.distance;
  }
  assert.ok(distAfterClear > 3.8, `camera should smoothly damp back toward targetDistance, got ${distAfterClear}`);

  // Verify terrain floor clearance prevents camera from dipping below ground
  const lowPitch = camera.computePose({
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    yaw: 0,
    pitch: 1.0, // looking up pushes camera down behind player
    dt: 0.016,
    raycast: () => Infinity,
    terrainHeight: () => 1.0,
    instant: true,
  });
  assert.ok(lowPitch.position.y >= 1.32 - 1e-6, `camera y (${lowPitch.position.y}) must stay above terrain + clearance`);
});

test("swimming automatically switches from first-person to third-person and restores on exit", () => {
  const camera = new ThirdPersonCameraController({ initialMode: "first-person" });
  assert.equal(camera.mode, "first-person");

  // Entering water while in first-person switches smoothly to third-person
  const enter = camera.setSwimCameraOverride(true);
  assert.equal(enter.mode, "third-person");
  assert.equal(enter.modeChanged, true);
  assert.equal(camera.isThirdPerson(), true);

  // Repeated true while swimming is a no-op
  const stay = camera.setSwimCameraOverride(true);
  assert.equal(stay.mode, "third-person");
  assert.equal(stay.modeChanged, false);

  // Leaving water restores original first-person mode
  const exit = camera.setSwimCameraOverride(false);
  assert.equal(exit.mode, "first-person");
  assert.equal(exit.modeChanged, true);
  assert.equal(camera.isFirstPerson(), true);

  // If already in third-person before swimming, stays third-person on exit
  camera.setMode("third-person");
  assert.equal(camera.setSwimCameraOverride(true).modeChanged, false);
  const exitTp = camera.setSwimCameraOverride(false);
  assert.equal(exitTp.mode, "third-person");
  assert.equal(exitTp.modeChanged, false);
});
