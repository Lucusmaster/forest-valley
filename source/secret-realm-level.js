/**
 * source/secret-realm-level.js (v2 Polished)
 * Complete box-garden Secret Realm ("沉星镜渊") assembler & zero-reload portal switcher.
 * - Supports optional loaded Blender hero GLB models with procedural fallbacks
 * - Adds 48 instanced glowing crystal clusters + 500 reverse-gravity climax droplets
 * - Adds unified E-key proximity interact() for sluice steles, light mirrors, sunken core & star core
 * - Adds sampleFloorY(x, z) for moving rafts, dissolved mist platforms & rising spiral climax stairs
 * - Adds East Tidal Surge safe alcoves and 3D sonar wall contour scanning
 */

import * as T from "three";
import { SecretRealmStateStore, WATER_LEVEL_Y } from "./secret-realm-state.js";
import {
  createWaterCurtainMaterial,
  createGodRayMaterial,
  applyLanternDissolveShader,
  createWindRibbonMaterial,
  createSonarPulseMaterial,
  applySonarScanShader,
  createTidalSurgeMaterial,
  createEnergyConduitMaterial,
  createAbyssLakeMaterial,
  createClimaxDropletsMaterial,
} from "./secret-realm-vfx.js";
import {
  WaterLevelController,
  LightRayPuzzle,
  MistBridgeController,
  EchoChordPuzzle,
  SafeRespawnController,
} from "./secret-realm-puzzles.js";

export const REALM_ANCHORS = {
  entry_ledge: new T.Vector3(0, 2.6, 20),
  east_dock: new T.Vector3(24, 1.0, 2),
  west_brazier_1: new T.Vector3(-24, 1.4, 0),
  west_brazier_2: new T.Vector3(-36, 3.2, -3),
  west_brazier_3: new T.Vector3(-48, 5.4, 0),
  north_hall: new T.Vector3(0, 1.4, -25),
  star_chamber: new T.Vector3(0, 9.0, 38),
};

const EAST_SAFE_ALCOVES = [
  { center: new T.Vector3(28, -3.5, 6.2), radius: 2.4 },
  { center: new T.Vector3(36, -3.5, -6.2), radius: 2.4 },
  { center: new T.Vector3(44, -3.5, 5.8), radius: 2.4 },
];

export function createSecretRealmSystem({
  scene,
  mainWorldGroup,
  models = null, // Optional map of preloaded GLB roots from model-kit.js
  onRealmToggle = null,
  onNetworkEvent = null,
  onClimaxReward = null,
  onStatusHint = null,
}) {
  const realmGroup = new T.Group();
  realmGroup.name = "SecretRealm_SunkenStarAbyss";
  realmGroup.visible = false;
  scene.add(realmGroup);

  let active = false;
  const modelMounts = [];
  function hero(key, mesh, y = 0) {
    modelMounts.push({ key: "realm_" + key, mesh, y });
    return mesh;
  }
  function setModels(scenes) {
    for (const mount of modelMounts) {
      const root = scenes?.[mount.key];
      if (!root || mount.loaded) continue;
      mount.loaded = true;
      const model = root.clone(true);
      model.traverse(part => {
        if (part.isMesh) {
          part.geometry = part.geometry.clone();
          part.material = Array.isArray(part.material) ? part.material.map(m => m.clone()) : part.material.clone();
        }
      });
      model.position.y += mount.y;
      mount.mesh.material = mount.mesh.material.clone();
      mount.mesh.material.visible = false;
      mount.mesh.add(model);
    }
  }
  let climaxTime = -1;
  let carryingEastCore = false;
  let sunkenReverseSwitchHit = false;
  let beamHitsStarChamber = false;
  const activePulses = [];

  // Shared 3D sonar scan uniforms injected into cavern architecture
  const sonarScanUniforms = {
    uSonarOrigin: { value: new T.Vector3() },
    uSonarRadius: { value: 0 },
    uSonarStrength: { value: 0 },
  };

  const store = new SecretRealmStateStore({
    onChange(eventType, state, detail) {
      if (eventType === "water") {
        waterCtrl.setTargetLevel(state.waterLevel);
        syncSluiceSteles();
        refreshLightBeams(detail.fromRemote);
        if (!detail.fromRemote) onNetworkEvent?.("realm-water", { level: state.waterLevel });
      } else if (eventType === "mirror") {
        syncMirrorMeshes();
        refreshLightBeams(detail.fromRemote);
        if (!detail.fromRemote) {
          onNetworkEvent?.("realm-mirror", { mirrorId: detail.mirrorId, angle: detail.angle });
        }
      } else if (eventType === "brazier") {
        syncBrazierLights();
        if (!detail.fromRemote) onNetworkEvent?.("realm-brazier", { brazierId: detail.brazierId });
      } else if (eventType === "seal") {
        if (detail.seal === "eastTide") { eastCoreMesh.visible = false; carryingEastCore = false; }
        if (!detail.fromRemote) onNetworkEvent?.("realm-seal", { seal: detail.seal });
        if (detail.allUnlocked && climaxTime < 0 && !state.climaxCompleted) {
          climaxTime = 0;
        }
      } else if (eventType === "star-chamber") {
        syncStarChamber();
        if (!detail.fromRemote) onNetworkEvent?.("realm-star-chamber", {});
      } else if (eventType === "remote-snapshot") {
        waterCtrl.setTargetLevel(state.waterLevel);
        syncSluiceSteles();
        syncMirrorMeshes();
        syncBrazierLights();
        eastCoreMesh.visible = !carryingEastCore && !state.sealsUnlocked.eastTide;
        syncStarChamber();
        if (store.areAllSealsUnlocked() && climaxTime < 0 && !state.climaxCompleted) climaxTime = 0;
        refreshLightBeams(true);
      }
    },
  });

  // --- Shared Realm Materials (with 3D Sonar Contour Scan) ---
  const wetStoneMat = applySonarScanShader(
    new T.MeshStandardMaterial({ color: 0x162b36, roughness: 0.86, metalness: 0.06 }),
    sonarScanUniforms,
  );
  const mirrorMetalMat = new T.MeshStandardMaterial({ color: 0xbfe9ff, roughness: 0.08, metalness: 0.92 });
  const glowCyanMat = new T.MeshStandardMaterial({
    color: 0x38d9f5,
    emissive: new T.Color(0x38d9f5),
    emissiveIntensity: 1.65,
    roughness: 0.2,
  });
  const glowGoldMat = new T.MeshStandardMaterial({
    color: 0xffd166,
    emissive: new T.Color(0xffb35c),
    emissiveIntensity: 1.75,
    roughness: 0.25,
  });

  const platforms = [];
  function platform(x, y, z, width, depth, starChamber = false) {
    const mesh = new T.Mesh(new T.BoxGeometry(width, .7, depth), wetStoneMat);
    mesh.position.set(x, y - .35, z);
    realmGroup.add(mesh);
    platforms.push({ x, y, z, width, depth, mesh, starChamber });
  }
  platform(0, 2.6, 28, 9, 18);
  platform(0, 2.15, 15, 8, 8);
  platform(0, 1.65, -8, 15, 39);
  platform(0, 1.4, 2, 10, 10);
  platform(0, 1.4, -32, 12, 13);
  platform(0, 7.9, 38, 8, 4, true);
  for (let i = 0; i < 10; i++) platform(2, 3.1 + i * .5, 25 + i * 1.3, 2.5, 1.4, true);
  platform(12, 1.4, 12, 17, 6);
  platform(-13, 1.4, 12, 19, 6);
  platform(19, 1.05, 9, 7, 8);
  platform(24, 1.0, 6, 5, 5);
  platform(24, 6.85, 1, 5, 5);
  platform(25, -.2, 1, 6, 4);
  platform(28, -1.65, 1, 5, 4);
  platform(34, -3.85, 0, 30, 17);
  platform(24, -3.85, 0, 8, 11);
  platform(22, 1.65, -4, 6, 5);
  platform(10, 1.65, -18, 8, 6);
  platform(-12, 1.65, -18, 13, 7);
  platform(-22, 1.4, 2, 7, 22);
  platform(-36, 3.2, -3, 3, 3);
  platform(-48, 5.4, 0, 5, 5);
  platform(15, 1.65, -13, 13, 5);
  platform(-12, 1.65, -5, 13, 5);

  // --- 1. Abyss Mirror Lake (VFX 7) & Water Curtain Entrance (VFX 1) ---
  const lakeGeo = new T.CircleGeometry(58, 64);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = createAbyssLakeMaterial();
  const lakeMesh = new T.Mesh(lakeGeo, lakeMat);
  lakeMesh.position.y = WATER_LEVEL_Y[store.state.waterLevel];
  realmGroup.add(lakeMesh);

  const curtainMat = createWaterCurtainMaterial();
  const curtainMesh = new T.Mesh(new T.PlaneGeometry(7.5, 9.0, 20, 20), curtainMat);
  curtainMesh.position.set(0, 4.5, 35.5);
  realmGroup.add(curtainMesh);

  // --- 2. Central Sunken Star Tower, Seal Rings & Rising Spiral Climax Stairs ---
  const towerGroup = new T.Group();
  const towerCore = hero("central_tower", new T.Mesh(new T.CylinderGeometry(3.2, 4.8, 18, 12), wetStoneMat), -5);
  towerCore.position.y = 5;
  towerGroup.add(towerCore);

  const sealRings = [0, 1, 2].map((idx) => {
    const ring = new T.Mesh(new T.TorusGeometry(5.2 + idx * 0.7, 0.24, 12, 36), glowCyanMat.clone());
    ring.position.y = 4.2 + idx * 3.4;
    ring.rotation.x = Math.PI / 2;
    towerGroup.add(ring);
    return ring;
  });

  // 16 Spiral steps around the central tower that rise from the lake during Climax
  const spiralSteps = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2.2;
    const step = new T.Mesh(new T.BoxGeometry(2.4, 0.35, 1.5), wetStoneMat);
    const targetY = 1.2 + i * 1.05;
    step.position.set(Math.cos(angle) * 5.6, store.state.climaxCompleted ? targetY : -6.0, Math.sin(angle) * 5.6);
    step.rotation.y = -angle;
    step.userData.targetY = targetY;
    towerGroup.add(step);
    return step;
  });

  const starCoreMesh = new T.Mesh(new T.OctahedronGeometry(1.15, 1), glowGoldMat);
  starCoreMesh.position.y = 18.8;
  towerGroup.add(starCoreMesh);
  realmGroup.add(towerGroup);

  // Volumetric Skylight God Ray & 500 Reverse-Gravity Climax Droplets (VFX 2 & 8)
  const skylightMat = createGodRayMaterial({ color: 0xfff1cf, intensity: 1.5 });
  const skylightRay = new T.Mesh(new T.CylinderGeometry(2.8, 9.5, 36, 24, 1, true), skylightMat);
  skylightRay.position.set(0, 20, 0);
  skylightRay.visible = store.state.climaxCompleted;
  realmGroup.add(skylightRay);

  const dropletCount = 500;
  const dropletGeo = new T.InstancedBufferGeometry();
  const baseDrop = new T.OctahedronGeometry(0.08, 0);
  dropletGeo.index = baseDrop.index;
  dropletGeo.attributes.position = baseDrop.attributes.position;
  const seeds = new Float32Array(dropletCount * 3);
  for (let i = 0; i < dropletCount; i++) {
    seeds[i * 3] = 2.8 + Math.random() * 11.5;
    seeds[i * 3 + 1] = Math.random();
    seeds[i * 3 + 2] = 0.5 + Math.random() * 1.2;
  }
  dropletGeo.setAttribute("aSeed", new T.InstancedBufferAttribute(seeds, 3));
  dropletGeo.instanceCount = dropletCount;
  const dropletMat = createClimaxDropletsMaterial();
  const dropletMesh = new T.Mesh(dropletGeo, dropletMat);
  dropletMesh.frustumCulled = false;
  dropletMesh.visible = store.state.climaxCompleted;
  realmGroup.add(dropletMesh);

  // --- 3. Instanced Glowing Crystal Clusters (48 instances = 1 Draw Call) ---
  const crystalCount = 48;
  const crystalGeo = new T.ConeGeometry(0.32, 1.8, 6);
  const crystalInst = new T.InstancedMesh(crystalGeo, glowCyanMat, crystalCount);
  const dummy = new T.Object3D();
  for (let i = 0; i < crystalCount; i++) {
    const a = (i / crystalCount) * Math.PI * 2;
    const rad = 24 + (i % 5) * 4.5;
    dummy.position.set(Math.cos(a) * rad, -2.5 + (i % 6) * 2.2, Math.sin(a) * rad);
    dummy.rotation.set((i % 3 - 1) * 0.25, a, (i % 2 ? 1 : -1) * 0.2);
    dummy.scale.setScalar(0.65 + (i % 4) * 0.35);
    dummy.updateMatrix();
    crystalInst.setMatrixAt(i, dummy.matrix);
  }
  crystalInst.instanceMatrix.needsUpdate = true;
  realmGroup.add(crystalInst);
  const heroCrystal = hero("crystal_cluster", new T.Mesh(new T.ConeGeometry(.7, 2.4, 6), glowCyanMat));
  heroCrystal.position.set(-3.4, 2.6, 23);
  realmGroup.add(heroCrystal);
  const starFish = hero("star_fish", new T.Mesh(new T.OctahedronGeometry(.45), glowGoldMat));
  realmGroup.add(starFish);

  // --- 4. Floating Spirit Rafts & Three Sluice Steles ---
  const rafts = [
    { x: 20.7, z: 4, minFloorY: -3.8 },
    { x: -16, z: -12, minFloorY: -3.8 },
  ].map((cfg) => {
    const raft = hero("spirit_raft", new T.Mesh(new T.BoxGeometry(3.6, 0.35, 2.4), wetStoneMat));
    raft.position.set(cfg.x, 0, cfg.z);
    raft.userData.minFloorY = cfg.minFloorY;
    realmGroup.add(raft);
    return raft;
  });
  const waterCtrl = new WaterLevelController(lakeMesh, rafts, store.state.waterLevel);
  waterCtrl.update(0, 0);

  const sluiceSteles = [
    { id: "stele_low", pos: new T.Vector3(24, -3.5, 3.4), delta: +1 },
    { id: "stele_mid", pos: new T.Vector3(24, 1.0, 6), delta: -1 },
    { id: "stele_high", pos: new T.Vector3(22, 7.2, 0), delta: +1 },
  ].map((s) => {
    const mesh = hero("sluice_stele", new T.Mesh(new T.BoxGeometry(1.1, 3.0, 0.5), wetStoneMat.clone()), -1.3);
    mesh.position.copy(s.pos);
    realmGroup.add(mesh);
    return { ...s, mesh };
  });

  function syncSluiceSteles() {
    sluiceSteles.forEach((s) => {
      s.mesh.material.emissive = new T.Color(0x38d9f5);
      s.mesh.material.emissiveIntensity = 0.25 + store.state.waterLevel * 0.35;
    });
  }

  // East sunken light core & reverse Star Chamber switch (Low Water objectives)
  const eastCoreMesh = new T.Mesh(new T.OctahedronGeometry(0.55, 0), glowGoldMat);
  eastCoreMesh.position.set(42, -3.2, 0);
  eastCoreMesh.visible = !store.state.sealsUnlocked.eastTide;
  realmGroup.add(eastCoreMesh);

  const eastAltarPos = new T.Vector3(24, 7.4, 2);
  const sunkenSwitchPos = new T.Vector3(38, -3.4, -5.5);

  // --- 5. Six Rotatable Light Mirrors + Dynamic Beams + Hit Flares ---
  const mirrorCoords = [
    [14, 1.4, 12],
    [22, 2.2, -4],
    [10, 2.6, -18],
    [-14, 1.6, 12],
    [-22, 2.4, -2],
    [-12, 2.8, -18],
  ];
  const mirrors = mirrorCoords.map(([x, y, z], id) => {
    const mesh = hero("light_mirror", new T.Mesh(new T.BoxGeometry(1.6, 2.4, 0.25), mirrorMetalMat), -2.25);
    mesh.position.set(x, y, z);
    mesh.userData.mirrorId = id;
    realmGroup.add(mesh);
    return { id, mesh, normalLocal: new T.Vector3(0, 0, 1) };
  });

  const receivers = [
    { id: "west_tower_lock", sealName: "westMist", pos: [-5.2, 4.2, 0] },
    { id: "star_chamber_lock", isStarChamber: true, pos: [0, 8.8, 35.0] },
  ].map((r) => {
    const mesh = new T.Mesh(new T.OctahedronGeometry(0.95, 0), glowCyanMat.clone());
    mesh.position.set(...r.pos);
    realmGroup.add(mesh);
    return { ...r, mesh };
  });

  const starChamberDoor = new T.Mesh(new T.BoxGeometry(4.2, 4.8, 0.6), wetStoneMat);
  starChamberDoor.position.set(0, 9.0, 36.2);
  realmGroup.add(starChamberDoor);
  function syncStarChamber() {
    starChamberDoor.visible = !store.state.starChamberOpened;
    for (const platform of platforms) {
      if (platform.starChamber) platform.mesh.visible = store.state.starChamberOpened;
    }
  }
  syncStarChamber();

  const emitters = [[3, 0, 60], [0, 1, 120]].map(([mirror, receiver, angle]) => {
    const target = mirrors[mirror].mesh.position;
    const heading = T.MathUtils.degToRad(angle);
    const normal = new T.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const dir = receivers[receiver].mesh.position.clone().sub(target).normalize().reflect(normal);
    return { origin: target.clone().addScaledVector(dir, -5), dir };
  });
  const lightPuzzle = new LightRayPuzzle({
    emitters,
    mirrors,
    receivers,
    blockers: [towerCore],
  });

  const beamGroup = new T.Group();
  realmGroup.add(beamGroup);
  const beamMat = createGodRayMaterial({ color: 0x7ef2ff, intensity: 1.9, speed: 1.2 });

  function syncMirrorMeshes() {
    for (const m of mirrors) {
      m.mesh.rotation.y = T.MathUtils.degToRad(store.state.mirrorAngles[m.id] ?? 0);
      m.mesh.updateMatrixWorld(true);
    }
  }

  function tryOpenStarChamber(fromRemote = false) {
    if (beamHitsStarChamber && sunkenReverseSwitchHit) {
      if (!store.openStarChamber({ fromRemote })) return;
      onStatusHint?.("星图密室已开启——瀑布上方传来古老星盘的共鸣");
    }
  }

  let beamWaterY = waterCtrl.currentY;
  function refreshLightBeams(fromRemote = false) {
    beamWaterY = waterCtrl.currentY;
    realmGroup.updateMatrixWorld(true);
    while (beamGroup.children.length) {
      const child = beamGroup.children.pop();
      child.geometry?.dispose();
    }
    const { segments, hitReceivers, hitPoints } = lightPuzzle.solve(waterCtrl.currentY);
    const up = new T.Vector3(0, 1, 0);
    for (const seg of segments) {
      const len = seg.start.distanceTo(seg.end);
      if (len < 0.05) continue;
      const geo = new T.CylinderGeometry(0.16, 0.16, len, 8, 1, true);
      const mesh = new T.Mesh(geo, beamMat);
      mesh.position.copy(seg.start).add(seg.end).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(up, seg.end.clone().sub(seg.start).normalize());
      beamGroup.add(mesh);
    }
    for (const hp of hitPoints) {
      const flare = new T.Mesh(new T.OctahedronGeometry(hp.kind === "receiver" ? 0.55 : 0.28, 0), glowCyanMat);
      flare.position.copy(hp.point);
      beamGroup.add(flare);
    }
    if (hitReceivers.has("west_tower_lock")) store.unlockSeal("westMist", { fromRemote });
    beamHitsStarChamber = hitReceivers.has("star_chamber_lock");
    tryOpenStarChamber(fromRemote);
  }

  // --- 6. West-Zone Lantern Dissolve Platforms, Wind Ribbon & Braziers ---
  const mistPlatforms = [-28, -32, -36, -40, -44].map((x, idx) => {
    const mat = applyLanternDissolveShader(wetStoneMat.clone());
    const mesh = new T.Mesh(new T.BoxGeometry(2.8, 0.45, 2.8), mat);
    mesh.position.set(x, 1.4 + idx * 0.85, (idx % 2 === 0 ? 1 : -1) * 1.4);
    mesh.userData = { halfWidth: 1.45, halfDepth: 1.45, halfHeight: 0.225 };
    realmGroup.add(mesh);
    return mesh;
  });
  const mistCtrl = new MistBridgeController(mistPlatforms);

  const windCurve = new T.CatmullRomCurve3([
    new T.Vector3(-36, 3.0, -14),
    new T.Vector3(-36, 3.5, 0),
    new T.Vector3(-36, 3.0, 14),
  ]);
  const windRibbonMat = createWindRibbonMaterial();
  const windRibbon = new T.Mesh(new T.TubeGeometry(windCurve, 28, 0.25, 6, false), windRibbonMat);
  realmGroup.add(windRibbon);

  const braziers = ["west_brazier_1", "west_brazier_2", "west_brazier_3"].map((id) => {
    const pos = REALM_ANCHORS[id];
    const mesh = hero("ancient_brazier", new T.Mesh(new T.CylinderGeometry(0.55, 0.35, 1.1, 8), wetStoneMat.clone()));
    mesh.position.set(pos.x, pos.y - 0.5, pos.z);
    mesh.userData.brazierId = id;
    realmGroup.add(mesh);
    return { id, mesh };
  });

  function syncBrazierLights() {
    for (const b of braziers) {
      const lit = store.state.litBraziers.includes(b.id);
      b.mesh.material.emissive = new T.Color(lit ? 0xff9d3b : 0x000000);
      b.mesh.material.emissiveIntensity = lit ? 1.5 : 0;
    }
  }

  // --- 7. North-Zone Echo Chord & East-Zone Tidal Surge ---
  const echoPuzzle = new EchoChordPuzzle();
  const focalRingPos = new T.Vector3(0, 1.4, -34);

  const bell = hero("resonance_bell", new T.Mesh(new T.CylinderGeometry(.62, .85, 1.6, 12), glowGoldMat), -.7);
  bell.position.copy(focalRingPos).add(new T.Vector3(0, 1, -2.5));
  realmGroup.add(bell);
  const focalRing = new T.Mesh(new T.RingGeometry(1.2, 1.32, 36), glowCyanMat);
  focalRing.rotation.x = -Math.PI / 2;
  focalRing.position.copy(focalRingPos).y += .02;
  realmGroup.add(focalRing);

  const surgeMat = createTidalSurgeMaterial();
  const surgeWaveMesh = new T.Mesh(new T.PlaneGeometry(14, 4.2, 24, 12), surgeMat);
  surgeWaveMesh.position.set(34, -2.1, 0);
  surgeWaveMesh.rotation.y = -Math.PI / 2;
  surgeWaveMesh.visible = false;
  realmGroup.add(surgeWaveMesh);

  const conduitMats = [0, 1, 2].map(() => createEnergyConduitMaterial(0x38d9f5));
  const conduitPaths = [
    [new T.Vector3(24, 1, 0), new T.Vector3(12, 3, 0), new T.Vector3(4.5, 4.2, 0)],
    [new T.Vector3(-24, 1, 0), new T.Vector3(-12, 4, 0), new T.Vector3(-4.5, 7.6, 0)],
    [new T.Vector3(0, 1, -24), new T.Vector3(0, 6, -12), new T.Vector3(0, 11.0, -4.5)],
  ];
  conduitPaths.forEach((pts, i) => {
    const tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.14, 6, false), conduitMats[i]);
    realmGroup.add(tube);
  });

  const respawnCtrl = new SafeRespawnController(REALM_ANCHORS, EAST_SAFE_ALCOVES);

  syncSluiceSteles();
  syncMirrorMeshes();
  syncBrazierLights();
  refreshLightBeams();

  setModels(models);
  const exitVeil = new T.Vector3(0, 2.6, 35);
  function findInteraction(pos) {
    const at = (point, radius, label, run) => pos.distanceTo(point) <= radius && {
      label, anchor: [point.x, point.y + .7, point.z], run,
    };
    for (const stele of sluiceSteles) {
      const action = at(stele.pos, 3, "调节水位", () => {
        const level = (store.state.waterLevel + 1) % 3;
        store.setWaterLevel(level);
        onStatusHint?.(["低水位", "中水位", "高水位"][level]);
      });
      if (action) return action;
    }
    for (const mirror of mirrors) {
      const action = at(mirror.mesh.position, 3, "转动光镜", () => store.rotateMirror(mirror.id, 15));
      if (action) return action;
    }
    for (const brazier of braziers) {
      const action = at(brazier.mesh.position, 2.6, "点燃火盆", () => {
        store.lightBrazier(brazier.id);
        mistCtrl.refillOil();
      });
      if (action) return action;
    }
    if (!store.state.sealsUnlocked.eastTide) {
      const action = carryingEastCore
        ? at(eastAltarPos, 3.2, "放入光核", () => store.unlockSeal("eastTide"))
        : at(eastCoreMesh.position, 2.6, "拾取湖底光核", () => {
          carryingEastCore = true;
          eastCoreMesh.visible = false;
        });
      if (action) return action;
    }
    if (!store.state.sealsUnlocked.northEcho) {
      const action = at(focalRingPos, 3.2, "查看回声环", () => onStatusHint?.("用手碟敲 1（D），听到回声时敲 5（A）"));
      if (action) return action;
    }
    if (!sunkenReverseSwitchHit && store.state.waterLevel === 0) {
      const action = at(sunkenSwitchPos, 2.8, "触发湖底机关", () => {
        sunkenReverseSwitchHit = true;
        tryOpenStarChamber();
      });
      if (action) return action;
    }
    for (const raft of rafts) {
      const action = at(raft.position, 3, "登上灵筏", () => {
        pos.copy(raft.position);
        pos.y += .2;
      });
      if (action) return action;
    }
    if (store.state.climaxCompleted) {
      const action = at(starCoreMesh.position, 3.6, "前往瀑布顶", () => "waterfall-top");
      if (action) return action;
    }
    return at(exitVeil, 3, "离开沉星镜渊", () => "exit");
  }

  return {
    setModels,
    findInteraction,
    group: realmGroup,
    store,
    isActive: () => active,

    enter(playerPos) {
      if (active) return;
      active = true;
      store.unlockEntrance();
      if (mainWorldGroup) mainWorldGroup.visible = false;
      realmGroup.visible = true;
      playerPos.copy(REALM_ANCHORS.entry_ledge);
      onRealmToggle?.(true, store.state);
    },

    exit(playerPos, returnToWaterfallTop = false) {
      if (!active) return;
      active = false;
      realmGroup.visible = false;
      if (mainWorldGroup) mainWorldGroup.visible = true;
      onRealmToggle?.(false, { returnToWaterfallTop, state: store.state });
    },

    /** Unified E-key interaction handler for all Secret Realm puzzle objects */
    interact(playerPos) {
      if (!active) return null;
      const action = findInteraction(playerPos);
      if (!action) return null;
      const result = action.run();
      if (result === "exit" || result === "waterfall-top") this.exit(playerPos, result === "waterfall-top");
      return action;
    },

    sampleFloorY(x, z, feetY = Infinity) {
      if (!active) return null;
      let floor = -Infinity;
      const accept = height => {
        if (height !== null && height <= feetY + .58) floor = Math.max(floor, height);
      };
      for (const p of platforms) {
        if (p.mesh.visible && Math.abs(x - p.x) <= p.width / 2 && Math.abs(z - p.z) <= p.depth / 2) accept(p.y);
      }
      accept(mistCtrl.sampleSolidFloorY(x, z));
      for (const raft of rafts) {
        if (Math.abs(x - raft.position.x) <= 1.85 && Math.abs(z - raft.position.z) <= 1.25) accept(raft.position.y + .2);
      }
      for (const step of spiralSteps) {
        if (step.position.y > -2 && Math.hypot(x - step.position.x, z - step.position.z) <= 1.15) accept(step.position.y + .18);
      }
      return Number.isFinite(floor) ? floor : null;
    },

    spawnSonarPulse(origin, color = 0x38d9f5) {
      const mat = createSonarPulseMaterial(color);
      const mesh = new T.Mesh(new T.SphereGeometry(1, 20, 14), mat);
      mesh.position.copy(origin);
      realmGroup.add(mesh);
      activePulses.push({ mesh, mat, origin: origin.clone(), age: 0, duration: 1.1 });
    },

    onHandpanNote(midi, playerPos) {
      if (!active) return null;
      this.spawnSonarPulse(playerPos);
      const onFocal = playerPos.distanceTo(focalRingPos) <= 3.2;
      const res = echoPuzzle.onNotePlayed(midi, onFocal);
      if (res.status === "chord-unlocked") {
        this.spawnSonarPulse(focalRingPos, 0xffd166);
        store.unlockSeal("northEcho");
        onStatusHint?.("北侧回声封印已震碎");
      }
      return res;
    },

    update(dt, clock, { playerPos, lanternOn, onTeleport }) {
      if (!active) return { fade01: 0, surgeWarning01: 0, oil01: 1, windPushZ: 0 };

      curtainMat.uniforms.uTime.value = clock;
      skylightMat.uniforms.uTime.value = clock;
      beamMat.uniforms.uTime.value = clock;
      windRibbonMat.uniforms.uTime.value = clock;
      surgeMat.uniforms.uTime.value = clock;
      lakeMat.uniforms.uTime.value = clock;
      dropletMat.uniforms.uTime.value = clock;

      waterCtrl.update(dt, clock);
      if (Math.abs(waterCtrl.currentY - beamWaterY) > .04) {
        refreshLightBeams();
      }

      sealRings.forEach((ring, i) => {
        ring.rotation.z += dt * (0.25 + i * 0.12) * (i % 2 === 0 ? 1 : -1);
      });
      starCoreMesh.rotation.y += dt * 0.8;
      starFish.position.set(Math.cos(clock * .4) * 10, waterCtrl.currentY - .3, Math.sin(clock * .4) * 10);
      starFish.rotation.y = -clock * .4;

      const mist = mistCtrl.update(dt, playerPos, lanternOn, clock);
      windRibbonMat.uniforms.uDarkReveal.value = mist.darkReveal01;
      windRibbonMat.uniforms.uWindStrength.value = mist.windStrength;

      for (const b of braziers) {
        if (store.state.litBraziers.includes(b.id) && playerPos.distanceTo(b.mesh.position) < 2.6) {
          store.lightBrazier(b.id);
          mistCtrl.refillOil();
        }
      }

      // Update Sonar Pulses & Drive Wall Sonar Contour Scan
      if (activePulses.length > 0) {
        const latest = activePulses[activePulses.length - 1];
        const prog = Math.min(1, latest.age / latest.duration);
        sonarScanUniforms.uSonarOrigin.value.copy(latest.origin);
        sonarScanUniforms.uSonarRadius.value = 0.5 + prog * 21.5;
        sonarScanUniforms.uSonarStrength.value = 1.0 - prog;
      } else {
        sonarScanUniforms.uSonarStrength.value = 0;
      }

      for (let i = activePulses.length - 1; i >= 0; i--) {
        const p = activePulses[i];
        p.age += dt;
        const prog = Math.min(1, p.age / p.duration);
        p.mat.uniforms.uProgress.value = prog;
        p.mesh.scale.setScalar(0.5 + prog * 21.5);
        if (prog >= 1) {
          realmGroup.remove(p.mesh);
          p.mesh.geometry.dispose();
          p.mat.dispose();
          activePulses.splice(i, 1);
        }
      }

      // Underground Tidal Surge with Safe Alcove Protection
      const surge = store.tickSurge(dt);
      lakeMat.uniforms.uSurgeIntensity.value = surge.warning01;
      surgeWaveMesh.visible = surge.phase === "surge";
      if (surge.phase === "surge") {
        surgeWaveMesh.position.x = 48 - surge.waveProgress * 28;
        surgeMat.uniforms.uOpacity.value = Math.sin(surge.waveProgress * Math.PI);
        const hitByWave = playerPos.x > 22 && playerPos.y < -2.2
          && Math.abs(playerPos.x - surgeWaveMesh.position.x) < 2.2
          && !respawnCtrl.isProtectedInAlcove(playerPos);
        if (hitByWave) {
          if (carryingEastCore) {
            carryingEastCore = false;
            eastCoreMesh.visible = true;
          }
          respawnCtrl.trigger("entry_ledge");
        }
      }

      if (playerPos.y < -7.5) {
        if (carryingEastCore) { carryingEastCore = false; eastCoreMesh.visible = !store.state.sealsUnlocked.eastTide; }
        respawnCtrl.trigger(store.state.lastSafeAnchor);
      }

      // 8-second Climax Sequence (energy conduits -> skylight -> rising spiral stairs -> droplets)
      if (climaxTime >= 0 && climaxTime < 8.0) {
        climaxTime += dt;
        conduitMats.forEach((m) => {
          m.uniforms.uTime.value = clock;
          m.uniforms.uFill.value = Math.min(1, climaxTime / 2.5);
        });
        if (climaxTime >= 2.5) {
          skylightRay.visible = true;
          dropletMesh.visible = true;
          const rise01 = Math.min(1, (climaxTime - 2.5) / 3.5);
          lakeMat.uniforms.uClimaxGlow.value = rise01;
          dropletMat.uniforms.uIntensity.value = rise01;
          spiralSteps.forEach((step, idx) => {
            const local01 = Math.max(0, Math.min(1, (rise01 * 1.4) - (idx / spiralSteps.length) * 0.4));
            step.position.y = -6.0 + (step.userData.targetY + 6.0) * local01;
          });
        }
        if (climaxTime >= 8.0) {
          store.completeClimax();
          onClimaxReward?.();
        }
      } else if (store.state.climaxCompleted) {
        lakeMat.uniforms.uClimaxGlow.value = 1.0;
        dropletMat.uniforms.uIntensity.value = 1.0;
      }

      const fade01 = respawnCtrl.update(dt, (target) => onTeleport?.(target));
      return {
        fade01,
        surgeWarning01: surge.warning01,
        oil01: mist.oil01,
        windPushZ: mist.windPushZ,
        wet01: Math.max(0, 1 - playerPos.distanceTo(exitVeil) / 3),
      };
    },
  };
}
