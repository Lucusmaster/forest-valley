/**
 * source/secret-realm-level.js (v4 Master Scene, Backdrop & Architecture Upgrade)
 * Combines:
 * - Starry Zenith & Bioluminescent Rock Strata Cavern Backdrop Dome
 * - 4 Towering Perimeter Cave Waterfalls + Rising Base Mist Clouds
 * - 300 Drifting Bioluminescent Spore Motes
 * - Fluted Hero Central Star Temple + Twin Armillary Core
 * - 4 Monumental Ruined Stone Archways + Stepped Rune Causeways
 * - 36 Grounded 5-Spire Crystal Clusters (zero floating triangles!)
 * - Full Non-Overlapping HUD + Dramatic Multi-Layer Tidal Surge + Safe Alcove Arches
 */

import * as T from "three";
import { InstancedFrustumCompactor } from "./perf-level3-instancing.js";
import { SpiritRaftController } from "./spirit-raft-controller.js";
import {
  V11_LANDMARKS,
  V11_WALKABLE_RAMPS,
  V11_LAKEBED_GEYSERS,
  sampleV11CurrentAt,
} from "./secret-realm-v11-blueprint.js";
import { SecretRealmV11Engine } from "./secret-realm-v11-engine.js";
import { buildSecretRealmV11World } from "./secret-realm-v11-world.js";
import { createSecretRealmV11Hud } from "./secret-realm-v11-hud.js";
import {
  applySecretRealmAtmosphere,
  applySecretRealmStoneLookdev,
  createLuminousCrystalMaterial,
  createCavernSporeField,
} from "./secret-realm-lookdev.js";
import { cloneModel } from "./scene-model-placement.js";
import { SecretRealmStateStore, WATER_LEVEL_Y, SURGE_CONFIG } from "./secret-realm-state.js";
import { createSecretRealmHud } from "./secret-realm-hud.js";
import { createTempleStonePbrSet } from "./secret-realm-textures.js";
import {
  buildCrystalClusterGeometry,
  buildAncientArchway,
  buildRuneCauseway,
  buildHeroCentralTower,
  buildPerimeterCascades,
  createStarFishSchool,
  createDriftingLakeMist,
  buildUpperRuinedViaducts,
  buildCelestialAstrolabe,
  createUpdraftVortex,
  createInteractionMarker,
} from "./secret-realm-architecture.js";
import {
  createCavernBackdropMaterial,
  createCavernSporesMaterial,
  createWaterCurtainMaterial,
  createGodRayMaterial,
  applyLanternDissolveShader,
  createWindRibbonMaterial,
  createSonarPulseMaterial,
  applySonarScanShader,
  createTidalSurgeEnsemble,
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
  { center: new T.Vector3(28, -3.5, 6.2), radius: 2.6 },
  { center: new T.Vector3(36, -3.5, -6.2), radius: 2.6 },
  { center: new T.Vector3(44, -3.5, 5.8), radius: 2.6 },
];

export function createSecretRealmSystem({
  scene,
  mainWorldGroup,
  models = null,
  onRealmToggle = null,
  onNetworkEvent = null,
  onClimaxReward = null,
  onStatusHint = null,
}) {
  const realmGroup = new T.Group();
  realmGroup.name = "SecretRealm_SunkenStarAbyss";
  realmGroup.visible = false;
  scene.add(realmGroup);

  const hud = createSecretRealmHud();
  const v11Engine = new SecretRealmV11Engine();
  const v11World = buildSecretRealmV11World();
  const v11Hud = createSecretRealmV11Hud();
  realmGroup.add(v11World.root);

  let prevSceneFog = null;
  let srAtmosphereLights = null;
  let echoRingStartMs = -Infinity;
  const v11CamForward = new T.Vector3();

  const srLookdevUniforms = {
    uWaterLevelY: { value: WATER_LEVEL_Y[1] },
    uTime: { value: 0 },
  };
  const luminousCrystalMat = createLuminousCrystalMaterial();
  const sporeField = createCavernSporeField({ count: 220, radius: 34, height: 18 });
  realmGroup.add(sporeField.mesh);

  let active = false;
  let climaxTime = -1;
  let carryingEastCore = false;
  let sunkenReverseSwitchHit = false;
  let beamHitsStarChamber = false;
  const activePulses = [];

  const sonarScanUniforms = {
    uSonarOrigin: { value: new T.Vector3() },
    uSonarRadius: { value: 0 },
    uSonarStrength: { value: 0 },
  };

  const notify = (msg) => {
    hud.showToast(msg);
    onStatusHint?.(msg);
  };

  const store = new SecretRealmStateStore({
    onChange(eventType, state, detail) {
      if (eventType === "water") {
        waterCtrl.setTargetLevel(state.waterLevel);
        syncSluiceSteles();
        refreshLightBeams();
        if (!detail.fromRemote) onNetworkEvent?.("realm-water", { level: state.waterLevel });
      } else if (eventType === "mirror") {
        syncMirrorMeshes();
        refreshLightBeams();
        if (!detail.fromRemote) onNetworkEvent?.("realm-mirror", { mirrorId: detail.mirrorId, angle: detail.angle });
      } else if (eventType === "brazier") {
        syncBrazierLights();
        if (!detail.fromRemote) onNetworkEvent?.("realm-brazier", { brazierId: detail.brazierId });
      } else if (eventType === "seal") {
        syncZoneBeacons();
        if (!detail.fromRemote) onNetworkEvent?.("realm-seal", { seal: detail.seal });
        if (detail.allUnlocked && climaxTime < 0 && !state.climaxCompleted) climaxTime = 0;
      } else if (eventType === "star-chamber") {
        starChamberDoor.visible = false;
        if (!detail.fromRemote) onNetworkEvent?.("realm-star-chamber", {});
      } else if (eventType === "remote-snapshot") {
        waterCtrl.setTargetLevel(state.waterLevel);
        syncSluiceSteles();
        syncMirrorMeshes();
        syncBrazierLights();
        syncZoneBeacons();
        refreshLightBeams();
      }
    },
  });

  // --- 0. Rich 3-Tier Cavern Lighting Rig ---
  realmGroup.add(new T.HemisphereLight(0x5cc4e8, 0x1a3848, 1.55));
  const skylightDir = new T.DirectionalLight(0xe4f6ff, 1.45);
  skylightDir.position.set(14, 38, 18);
  realmGroup.add(skylightDir);
  const towerGlowLight = new T.DirectionalLight(0x38d9f5, 0.85);
  towerGlowLight.position.set(0, 14, 10);
  realmGroup.add(towerGlowLight);

  // --- Materials ---
  const stonePbr = createTempleStonePbrSet(512);
  const wetStoneMat = applySecretRealmStoneLookdev(
    applySonarScanShader(
      new T.MeshStandardMaterial({
        color: 0xffffff,
        map: stonePbr.map,
        normalMap: stonePbr.normalMap,
        normalScale: new T.Vector2(0.85, 0.85),
        roughnessMap: stonePbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.08,
      }),
      sonarScanUniforms,
    ),
    srLookdevUniforms,
  );
  const vineMat = new T.MeshStandardMaterial({
    color: 0x3ad4c8,
    emissive: new T.Color(0x1da8b8),
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.72,
    side: T.DoubleSide,
  });
  const bronzeMat = new T.MeshStandardMaterial({ color: 0xc2985d, roughness: 0.32, metalness: 0.80 });
  const mirrorMetalMat = new T.MeshStandardMaterial({ color: 0xd0f4ff, roughness: 0.07, metalness: 0.94 });
  const glowCyanMat = new T.MeshStandardMaterial({
    color: 0x4ae2ff, emissive: new T.Color(0x38d9f5), emissiveIntensity: 1.55, roughness: 0.2,
  });
  const glowGoldMat = new T.MeshStandardMaterial({
    color: 0xffd573, emissive: new T.Color(0xffb35c), emissiveIntensity: 1.65, roughness: 0.22,
  });

  // --- 1. Starry Zenith & Bioluminescent Rock Strata Backdrop Dome ---
  const backdropMat = createCavernBackdropMaterial();
  realmGroup.add(new T.Mesh(new T.SphereGeometry(84, 36, 24), backdropMat));

  // 4 Towering Perimeter Cave Waterfalls + Rising Base Mist Clouds
  const curtainMat = createWaterCurtainMaterial();
  const mistRingMat = createGodRayMaterial({ color: 0x8be4ff, intensity: 0.75, speed: 0.5 });
  realmGroup.add(buildPerimeterCascades(curtainMat, mistRingMat));

  // 300 Drifting Bioluminescent Spore Motes
  const sporeCount = 300;
  const sporeGeo = new T.BufferGeometry();
  const sporePos = new Float32Array(sporeCount * 3);
  const sporePhase = new Float32Array(sporeCount);
  for (let i = 0; i < sporeCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 6 + Math.random() * 52;
    sporePos[i * 3] = Math.cos(a) * rad;
    sporePos[i * 3 + 1] = -2.5 + Math.random() * 24;
    sporePos[i * 3 + 2] = Math.sin(a) * rad;
    sporePhase[i] = Math.random();
  }
  sporeGeo.setAttribute("position", new T.BufferAttribute(sporePos, 3));
  sporeGeo.setAttribute("aPhase", new T.BufferAttribute(sporePhase, 1));
  const sporeMat = createCavernSporesMaterial();
  realmGroup.add(new T.Points(sporeGeo, sporeMat));

  // Sunken Floor + Entry Promenade + Stepped Rune Causeways + 4 Monumental Ruined Archways
  const cavernFloor = new T.Mesh(new T.CircleGeometry(66, 48), wetStoneMat);
  cavernFloor.rotation.x = -Math.PI / 2;
  cavernFloor.position.y = -4.0;
  realmGroup.add(cavernFloor);

  const entryTerrace = new T.Mesh(new T.CylinderGeometry(6.8, 8.2, 6.4, 12), wetStoneMat);
  entryTerrace.position.set(0, -0.8, 21.5);
  realmGroup.add(entryTerrace);

  // Monumental Archways framing Entry, East, West & North wings
  [
    { pos: [0, 2.2, 16], rotY: 0 },
    { pos: [22, 0.2, 0], rotY: Math.PI / 2 },
    { pos: [-22, 0.2, 0], rotY: Math.PI / 2 },
    { pos: [0, 0.2, -22], rotY: 0 },
  ].forEach((cfg) => {
    const arch = buildAncientArchway({ stoneMat: wetStoneMat, bronzeMat, glowMat: glowCyanMat, amberMat: glowGoldMat, vineMat });
    arch.position.set(...cfg.pos);
    arch.rotation.y = cfg.rotY;
    realmGroup.add(arch);
  });

  // Stepped Rune Causeways guiding sightlines
  const northWalk = buildRuneCauseway({ stoneMat: wetStoneMat, runeMat: glowCyanMat, length: 14, width: 4.0 });
  northWalk.position.set(0, 1.1, -28);
  realmGroup.add(northWalk);
  realmGroup.add(buildUpperRuinedViaducts(wetStoneMat, bronzeMat));

  // V6: Star Chamber Interactive 3-Ring Celestial Astrolabe
  const astrolabe = buildCelestialAstrolabe(bronzeMat, glowGoldMat, glowCyanMat);
  astrolabe.group.position.set(0, 8.6, 40.5);
  realmGroup.add(astrolabe.group);
  const astrolabeSteps = [1, 2, 3];
  let astrolabeSolved = false;

  // V6+: 4 Spiraling Updraft Wind Vortex Pillars + 4 Always-On Lakebed Hydro-Lift Geysers
  const updrafts = [
    createUpdraftVortex(new T.Vector3(-23, 0.8, 3.5), 11.5, 2.3),
    createUpdraftVortex(new T.Vector3(24, -4.0, -4.5), 14.5, 3.0),
    createUpdraftVortex(new T.Vector3(34, -4.0, 2.0), 13.5, 2.8),
    createUpdraftVortex(new T.Vector3(0, 1.0, 9.5), 16.5, 2.5),
    createUpdraftVortex(new T.Vector3(12, -4.0, 12), 10.5, 2.9),
    createUpdraftVortex(new T.Vector3(-12, -4.0, 12), 10.5, 2.9),
    createUpdraftVortex(new T.Vector3(12, -4.0, -12), 10.5, 2.9),
    createUpdraftVortex(new T.Vector3(-12, -4.0, -12), 10.5, 2.9),
  ];
  updrafts.forEach((u) => realmGroup.add(u.group));
  const floatingMarkers = [];

  // Solo-friendly East Lakebed Return Staircase (y=-4.0 -> y=1.0) + High East Altar Terrace (y=7.4)
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const step = new T.Mesh(new T.BoxGeometry(1.1, 0.45, 3.4), wetStoneMat);
    step.position.set(32.0 - t * 8.0, -3.95 + t * 4.85, 2.0);
    realmGroup.add(step);
  }
  const eastHighTerrace = new T.Mesh(new T.CylinderGeometry(4.2, 4.6, 0.7, 10), wetStoneMat);
  eastHighTerrace.position.set(24, 7.05, 2);
  realmGroup.add(eastHighTerrace);
  const eastAltarPedestal = new T.Mesh(new T.CylinderGeometry(0.85, 1.15, 1.1, 8), wetStoneMat);
  eastAltarPedestal.position.set(24, 7.95, 2);
  realmGroup.add(eastAltarPedestal);
  const eastAltarMarker = createInteractionMarker(0xffd573);
  eastAltarMarker.position.set(24, 9.5, 2);
  realmGroup.add(eastAltarMarker);
  floatingMarkers.push(eastAltarMarker);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const step = new T.Mesh(new T.BoxGeometry(1.0, 0.4, 2.8), wetStoneMat);
    step.position.set(16.0 + t * 8.0, 1.0 + t * 6.3, -3.2);
    realmGroup.add(step);
  }
  const eastHighBridge = new T.Mesh(new T.BoxGeometry(3.2, 0.4, 5.6), wetStoneMat);
  eastHighBridge.position.set(24, 7.2, -0.6);
  realmGroup.add(eastHighBridge);

  // 24 Perimeter Rock Pillars + 36 Grounded 5-Spire Crystal Clusters (1 Draw Call each!)
  const pillarGeo = new T.CylinderGeometry(1.8, 3.6, 30, 7);
  const pillarInst = new T.InstancedMesh(pillarGeo, wetStoneMat, 24);
  const dummy = new T.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rad = 56 + (i % 3) * 4.5;
    dummy.position.set(Math.cos(a) * rad, 10.5, Math.sin(a) * rad);
    dummy.rotation.set(0, a, (i % 2 ? 1 : -1) * 0.07);
    dummy.scale.set(0.95 + (i % 3) * 0.35, 1.0 + (i % 4) * 0.2, 0.95 + (i % 2) * 0.3);
    dummy.updateMatrix();
    pillarInst.setMatrixAt(i, dummy.matrix);
  }
  pillarInst.instanceMatrix.needsUpdate = true;
  realmGroup.add(pillarInst);
  const pillarCompactor = new InstancedFrustumCompactor(pillarInst, 18.0, 140);

  const clusterGeo = buildCrystalClusterGeometry();
  const crystalInst = new T.InstancedMesh(clusterGeo, luminousCrystalMat, 36);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const rad = 26 + (i % 4) * 5.2;
    dummy.position.set(Math.cos(a) * rad, -4.0, Math.sin(a) * rad);
    dummy.rotation.set(0, a * 1.7, 0);
    dummy.scale.setScalar(0.85 + (i % 4) * 0.32);
    dummy.updateMatrix();
    crystalInst.setMatrixAt(i, dummy.matrix);
  }
  crystalInst.instanceMatrix.needsUpdate = true;
  realmGroup.add(crystalInst);
  const crystalCompactor = new InstancedFrustumCompactor(crystalInst, 5.0, 120);

  // --- 2. Abyss Mirror Lake & Entry Water Curtain ---
  const lakeGeo = new T.CircleGeometry(64, 64);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = createAbyssLakeMaterial();
  const lakeMesh = new T.Mesh(lakeGeo, lakeMat);
  lakeMesh.position.y = WATER_LEVEL_Y[store.state.waterLevel];
  realmGroup.add(lakeMesh);
  const starFishSchool = createStarFishSchool(24);
  realmGroup.add(starFishSchool.mesh);
  const lakeMist = createDriftingLakeMist(12);
  realmGroup.add(lakeMist.group);
  let waterVeilTimer = 0;

  const curtainMesh = new T.Mesh(new T.PlaneGeometry(7.5, 9.0, 20, 20), curtainMat);
  curtainMesh.position.set(0, 4.5, 35.5);
  realmGroup.add(curtainMesh);

  // --- 3. Hero Fluted Central Star Temple + Spiral Climax Stairs ---
  const heroTower = buildHeroCentralTower({ stoneMat: wetStoneMat, bronzeMat, glowCyanMat, glowGoldMat });
  realmGroup.add(heroTower.group);
  const { sealRings, armillaryGroup, starCore: starCoreMesh, collider: towerColliderMesh } = heroTower;

  const spiralSteps = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2.2;
    const step = new T.Mesh(new T.BoxGeometry(2.4, 0.35, 1.5), wetStoneMat);
    const targetY = 0.9 + i * 1.0;
    step.position.set(Math.cos(angle) * 5.8, store.state.climaxCompleted ? targetY : -6.0, Math.sin(angle) * 5.8);
    step.rotation.y = -angle;
    step.userData.targetY = targetY;
    heroTower.group.add(step);
    return step;
  });
  // World-space center of the Star Core inside armillaryGroup (local starCoreMesh.position is 0,0,0).
  const starCoreWorldPos = new T.Vector3(0, armillaryGroup.position.y, 0);
  const TOWER_CROWN_Y = 15.9;
  const TOWER_CROWN_RADIUS = 5.15;
  const TOWER_SHAFT_COLLIDER_RADIUS = 4.65;
  function isNearStarCore(playerPos) {
    const horiz = Math.hypot(playerPos.x - starCoreWorldPos.x, playerPos.z - starCoreWorldPos.z);
    return horiz <= 5.4 && playerPos.y >= 14.5 && playerPos.y <= 22.5;
  }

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
  const dropletMat = createClimaxDropletsMaterial();
  const dropletMesh = new T.Mesh(dropletGeo, dropletMat);
  dropletMesh.frustumCulled = false;
  dropletMesh.visible = store.state.climaxCompleted;
  realmGroup.add(dropletMesh);

  // --- 4. Zone Beacons & Warm-Lit Safe Alcove Arches ---
  const beaconMat = createGodRayMaterial({ color: 0x4ae2ff, intensity: 1.25, speed: 0.6 });
  const zoneBeacons = {
    eastTide: new T.Mesh(new T.CylinderGeometry(0.35, 0.9, 20, 12, 1, true), beaconMat),
    westMist: new T.Mesh(new T.CylinderGeometry(0.35, 0.9, 20, 12, 1, true), beaconMat),
    northEcho: new T.Mesh(new T.CylinderGeometry(0.35, 0.9, 20, 12, 1, true), beaconMat),
  };
  zoneBeacons.eastTide.position.set(42, 6.0, 0);
  zoneBeacons.westMist.position.set(-48, 14.0, 0);
  zoneBeacons.northEcho.position.set(0, 11.0, -34);
  Object.values(zoneBeacons).forEach((b) => realmGroup.add(b));

  function syncZoneBeacons() {
    zoneBeacons.eastTide.visible = !store.state.sealsUnlocked.eastTide;
    zoneBeacons.westMist.visible = !store.state.sealsUnlocked.westMist;
    zoneBeacons.northEcho.visible = !store.state.sealsUnlocked.northEcho;
  }

  EAST_SAFE_ALCOVES.forEach((alc) => {
    const archGroup = new T.Group();
    archGroup.position.set(alc.center.x, -4.0, alc.center.z);
    const arch = new T.Mesh(new T.TorusGeometry(2.0, 0.38, 8, 18, Math.PI), wetStoneMat);
    arch.position.y = 1.8;
    const padRing = new T.Mesh(new T.RingGeometry(1.6, 2.2, 24), glowGoldMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.08;
    const warmLantern = new T.Mesh(new T.OctahedronGeometry(0.28, 0), glowGoldMat);
    warmLantern.position.y = 2.2;
    archGroup.add(arch, padRing, warmLantern);
    realmGroup.add(archGroup);
  });

  // --- 5. Rafts, Sluice Steles, Mirrors, Braziers & Puzzles ---
  const rafts = [
    { x: 20, z: 4, minFloorY: -3.8 },
    { x: -16, z: -12, minFloorY: -3.8 },
  ].map((cfg) => {
    const raft = new T.Group();
    const deck = new T.Mesh(new T.BoxGeometry(3.6, 0.3, 2.4), bronzeMat);
    const lantern = new T.Mesh(new T.OctahedronGeometry(0.28, 0), glowGoldMat);
    lantern.position.set(1.4, 0.75, 0);
    raft.add(deck, lantern);
    raft.position.set(cfg.x, 0, cfg.z);
    raft.userData.minFloorY = cfg.minFloorY;
    realmGroup.add(raft);
    return raft;
  });
  const raftCtrl = new SpiritRaftController(rafts);
  const waterCtrl = new WaterLevelController(lakeMesh, [], store.state.waterLevel);

  const sluiceSteles = [
    { id: "stele_low", pos: new T.Vector3(24, -3.5, -2) },
    { id: "stele_mid", pos: new T.Vector3(24, 1.0, 6) },
    { id: "stele_high", pos: new T.Vector3(22, 7.2, 0) },
  ].map((s) => {
    const grp = new T.Group();
    grp.position.copy(s.pos);
    const body = new T.Mesh(new T.CylinderGeometry(0.45, 0.65, 3.0, 6), wetStoneMat);
    const slots = [0, 1, 2].map((idx) => {
      const slot = new T.Mesh(new T.BoxGeometry(0.45, 0.22, 0.52), glowCyanMat.clone());
      slot.position.y = -0.6 + idx * 0.65;
      grp.add(slot);
      return slot;
    });
    grp.add(body);
    const mkr = createInteractionMarker(0x7ef2ff);
    mkr.position.y = 2.35;
    grp.add(mkr);
    floatingMarkers.push(mkr);
    realmGroup.add(grp);
    return { ...s, mesh: grp, slots };
  });

  function syncSluiceSteles() {
    sluiceSteles.forEach((s) => {
      s.slots.forEach((slot, idx) => {
        slot.material.emissiveIntensity = idx <= store.state.waterLevel ? 1.8 : 0.1;
      });
    });
  }

  const eastCoreMesh = new T.Mesh(new T.OctahedronGeometry(0.65, 0), glowGoldMat);
  eastCoreMesh.position.set(42, -3.1, 0);
  eastCoreMesh.visible = !store.state.sealsUnlocked.eastTide;
  realmGroup.add(eastCoreMesh);

  const eastAltarPos = new T.Vector3(24, 7.4, 2);
  const sunkenSwitchPos = new T.Vector3(38, -3.4, -5.5);

  const mirrorCoords = [
    [14, 1.4, 12], [22, 2.2, -4], [10, 2.6, -18],
    [-14, 1.6, 12], [-22, 2.4, -2], [-12, 2.8, -18],
  ];
  const mirrors = mirrorCoords.map(([x, y, z], id) => {
    const ped = new T.Mesh(new T.CylinderGeometry(0.75, 0.95, 1.2, 8), wetStoneMat);
    ped.position.set(x, y - 1.1, z);
    realmGroup.add(ped);
    const plate = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.16, 20), mirrorMetalMat);
    plate.rotation.x = Math.PI / 2;
    const frame = new T.Mesh(new T.TorusGeometry(0.98, 0.1, 8, 24), bronzeMat);
    const pivot = new T.Group();
    pivot.position.set(x, y, z);
    pivot.add(plate, frame);
    const mkr = createInteractionMarker(0xffd573);
    mkr.position.y = 1.65;
    pivot.add(mkr);
    floatingMarkers.push(mkr);
    realmGroup.add(pivot);
    return { id, mesh: plate, pivot, normalLocal: new T.Vector3(0, 1, 0) };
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
  starChamberDoor.visible = !store.state.starChamberOpened;
  realmGroup.add(starChamberDoor);

  const emitters = [[3, 60, 0], [0, 120, 1]].map(([mirror, angle, receiver]) => {
    const target = mirrors[mirror].pivot.position;
    const heading = T.MathUtils.degToRad(angle);
    const normal = new T.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const dir = receivers[receiver].mesh.position.clone().sub(target).normalize().reflect(normal);
    return { origin: target.clone().addScaledVector(dir, -5), dir };
  });
  const lightPuzzle = new LightRayPuzzle({
    emitters,
    mirrors,
    receivers,
    blockers: [towerColliderMesh],
  });

  const beamGroup = new T.Group();
  realmGroup.add(beamGroup);
  const beamMat = createGodRayMaterial({ color: 0x7ef2ff, intensity: 1.9, speed: 1.2 });

  function syncMirrorMeshes() {
    for (const m of mirrors) {
      m.pivot.rotation.y = T.MathUtils.degToRad(store.state.mirrorAngles[m.id] ?? 0);
      m.pivot.updateMatrixWorld(true);
    }
  }

  function tryOpenStarChamber() {
    if (beamHitsStarChamber && sunkenReverseSwitchHit) {
      store.openStarChamber();
      notify("星图密室已开启——瀑布上方传来古老星盘的共鸣");
    }
  }

  function refreshLightBeams() {
    while (beamGroup.children.length) {
      const child = beamGroup.children.pop();
      child.geometry?.dispose();
    }
    realmGroup.updateMatrixWorld(true);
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
    if (hitReceivers.has("west_tower_lock")) store.unlockSeal("westMist");
    beamHitsStarChamber = hitReceivers.has("star_chamber_lock");
    tryOpenStarChamber();
  }

  const mistPlatforms = [-28, -32, -36, -40, -44].map((x, idx) => {
    const mat = applyLanternDissolveShader(wetStoneMat.clone());
    const mesh = new T.Group();
    // The controller updates the dissolve uniforms on this platform.
    mesh.material = mat;
    mesh.add(new T.Mesh(new T.BoxGeometry(2.8, 0.45, 2.8), mat));
    mesh.position.set(x, 1.4 + idx * 0.85, (idx % 2 === 0 ? 1 : -1) * 1.4);
    mesh.userData = { halfWidth: 1.45, halfDepth: 1.45, halfHeight: 0.225 };
    realmGroup.add(mesh);
    return mesh;
  });
  const mistCtrl = new MistBridgeController(mistPlatforms);

  let heroModelsMounted = false;
  function setModels(scenes) {
    astrolabe.setModel(scenes?.realm_astrolabe);
    if (scenes?.realm_lotus_bridge) {
      for (const platform of mistPlatforms) {
        if (platform.userData.lotusMounted) continue;
        const lotus = cloneModel(scenes.realm_lotus_bridge);
        const pad = lotus.getObjectByName("LotusPad");
        if (!pad) continue;
        const bounds = new T.Box3().setFromObject(pad, true);
        const size = bounds.getSize(new T.Vector3());
        const scale = 2.9 / Math.min(size.x, size.z);
        lotus.scale.setScalar(scale);
        lotus.position.y = platform.userData.halfHeight - bounds.max.y * scale;
        lotus.traverse(mesh => {
          if (mesh.isMesh) applyLanternDissolveShader(mesh.material, platform.material.userData.dissolveUniforms);
        });
        platform.children[0].visible = false;
        platform.userData.lotusMounted = true;
        platform.add(lotus);
      }
    }
    if (!scenes || heroModelsMounted) return;
    const applyStoneShaderToModel = (obj) => {
      obj.traverse((o) => {
        if (o.isMesh && o.material && !/glow|rune|crystal|emissive|gold/i.test(o.material.name || "")) {
          applySecretRealmStoneLookdev(o.material, srLookdevUniforms);
        }
      });
    };
    if (scenes.sr_cavern_rib_arch) {
      for (const zPos of [-24, -8, 8, 24]) {
        const arch = cloneModel(scenes.sr_cavern_rib_arch);
        arch.position.set(0, -4.0, zPos);
        arch.scale.set(1.55, 1.35, 1.25);
        applyStoneShaderToModel(arch);
        realmGroup.add(arch);
      }
      heroModelsMounted = true;
    }
    if (scenes.sr_carved_pillar) {
      const pillarPositions = [
        [14, -4, 14], [-14, -4, 14], [14, -4, -14], [-14, -4, -14],
        [28, -4, 10], [-28, -4, 10], [28, -4, -10], [-28, -4, -10],
      ];
      for (const [px, py, pz] of pillarPositions) {
        const p = cloneModel(scenes.sr_carved_pillar);
        p.position.set(px, py, pz);
        p.scale.setScalar(1.35);
        applyStoneShaderToModel(p);
        realmGroup.add(p);
      }
    }
    if (scenes.sr_echo_bell_arch) {
      const bellArch = cloneModel(scenes.sr_echo_bell_arch);
      bellArch.position.set(0, 1.2, -34);
      bellArch.scale.setScalar(1.15);
      applyStoneShaderToModel(bellArch);
      realmGroup.add(bellArch);
    }
    if (scenes.sr_tide_sluice_monolith) {
      for (const s of sluiceSteles) {
        const mono = cloneModel(scenes.sr_tide_sluice_monolith);
        mono.position.set(0, -1.5, 0);
        mono.scale.setScalar(0.95);
        applyStoneShaderToModel(mono);
        s.mesh.children[0].visible = false;
        s.mesh.add(mono);
      }
    }
    if (scenes.sr_lotus_mirror_raft) {
      for (const raft of rafts) {
        const heroRaft = cloneModel(scenes.sr_lotus_mirror_raft);
        heroRaft.position.set(0, -0.15, 0);
        heroRaft.scale.setScalar(0.95);
        applyStoneShaderToModel(heroRaft);
        raft.children[0].visible = false;
        raft.add(heroRaft);
      }
    }
    if (scenes.sr_quartz_crystal_cluster) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.35;
        const c = cloneModel(scenes.sr_quartz_crystal_cluster);
        c.position.set(Math.cos(a) * 24, -4.0, Math.sin(a) * 24);
        c.rotation.y = a;
        c.scale.setScalar(1.35 + (i % 3) * 0.25);
        c.traverse((o) => {
          if (o.isMesh && /quartz|crystal/i.test(o.name || o.material?.name || "")) {
            o.material = luminousCrystalMat;
          }
        });
        realmGroup.add(c);
      }
    }
    if (scenes.sr_floating_ruin_platform) {
      for (const [fx, fy, fz] of [[-24, 1.2, 0], [24, 7.0, 0], [0, 1.2, -25]]) {
        const plat = cloneModel(scenes.sr_floating_ruin_platform);
        plat.position.set(fx, fy, fz);
        plat.scale.setScalar(1.25);
        applyStoneShaderToModel(plat);
        realmGroup.add(plat);
      }
    }
    if (scenes.sr_alcove_sanctuary) {
      for (const alc of EAST_SAFE_ALCOVES) {
        const shelter = cloneModel(scenes.sr_alcove_sanctuary);
        shelter.position.set(alc.center.x, alc.center.y - 0.5, alc.center.z);
        shelter.scale.setScalar(1.1);
        applyStoneShaderToModel(shelter);
        realmGroup.add(shelter);
      }
    }
  }
  if (models) setModels(models);

  const windCurve = new T.CatmullRomCurve3([
    new T.Vector3(-36, 3.0, -14), new T.Vector3(-36, 3.5, 0), new T.Vector3(-36, 3.0, 14),
  ]);
  const windRibbonMat = createWindRibbonMaterial();
  realmGroup.add(new T.Mesh(new T.TubeGeometry(windCurve, 28, 0.25, 6, false), windRibbonMat));

  const braziers = ["west_brazier_1", "west_brazier_2", "west_brazier_3"].map((id) => {
    const pos = REALM_ANCHORS[id];
    const mesh = new T.Mesh(new T.CylinderGeometry(0.62, 0.35, 1.1, 10), wetStoneMat.clone());
    mesh.position.set(pos.x, pos.y - 0.5, pos.z);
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

  const echoPuzzle = new EchoChordPuzzle();
  let echoPrimedUntil = 0;
  const focalRingPos = new T.Vector3(0, 1.4, -34);
  const focalVisual = new T.Mesh(new T.RingGeometry(2.4, 3.0, 32), glowCyanMat);
  focalVisual.rotation.x = -Math.PI / 2;
  focalVisual.position.copy(focalRingPos);
  realmGroup.add(focalVisual);
  const focalMarker = createInteractionMarker(0x52ebff);
  focalMarker.position.set(focalRingPos.x, focalRingPos.y + 1.8, focalRingPos.z);
  realmGroup.add(focalMarker);
  floatingMarkers.push(focalMarker);

  const surgeVfx = createTidalSurgeEnsemble();
  realmGroup.add(surgeVfx.waveGroup, surgeVfx.floorRushMesh);

  const conduitMats = [0, 1, 2].map(() => createEnergyConduitMaterial(0x38d9f5));
  const conduitPaths = [
    [new T.Vector3(24, 1, 0), new T.Vector3(12, 3, 0), new T.Vector3(4.5, 4.2, 0)],
    [new T.Vector3(-24, 1, 0), new T.Vector3(-12, 4, 0), new T.Vector3(-4.5, 7.6, 0)],
    [new T.Vector3(0, 1, -24), new T.Vector3(0, 6, -12), new T.Vector3(0, 11.0, -4.5)],
  ];
  conduitPaths.forEach((pts, i) => {
    realmGroup.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.14, 6, false), conduitMats[i]));
  });

  const respawnCtrl = new SafeRespawnController(REALM_ANCHORS, EAST_SAFE_ALCOVES);

  syncSluiceSteles();
  syncMirrorMeshes();
  syncBrazierLights();
  syncZoneBeacons();
  refreshLightBeams();

  function getContextualPrompt(playerPos) {
    if (raftCtrl.isPiloting()) {
      return "[WASD] 划船 · [Q] 遥控切换水位 · [E] 下船";
    }
    if (carryingEastCore && playerPos.distanceTo(eastAltarPos) <= 3.6) {
      return "[E] 放入光核，连通东侧潮汐水脉";
    }
    for (const s of sluiceSteles) {
      if (playerPos.distanceTo(s.pos) <= 3.2) return "[E] 切换全局水位（低 / 中 / 高）";
    }
    if (raftCtrl.findBoardableRaft(playerPos.x, playerPos.y, playerPos.z)) {
      return "[E] 登上浮舟掌舵（船上按 [Q] 可遥控水位）";
    }
    for (const m of mirrors) {
      if (playerPos.distanceTo(m.pivot.position) <= 3.2) return "[E] 旋转古石镜（+15°）调整光束";
    }
    if (!store.state.sealsUnlocked.eastTide && !carryingEastCore && playerPos.distanceTo(eastCoreMesh.position) <= 2.8) {
      return "[F] 拾取 湖底光核";
    }
    if (!store.state.sealsUnlocked.northEcho && playerPos.distanceTo(focalRingPos) <= 3.6) {
      return Date.now() < echoPrimedUntil
        ? "[E] 回声正在返回！按 [E] 叠敲第二音 A 解开北封印"
        : "[E] 敲响回声石环（第一音 D），无需打开乐器";
    }
    if (store.state.starChamberOpened && !astrolabeSolved && playerPos.distanceTo(astrolabe.group.position) <= 3.8) {
      return "[E] 旋转星盘环，校准沉星密室星轨";
    }
    if (isNearStarCore(playerPos)) {
      return store.state.climaxCompleted
        ? "[E] 触碰沉星核心，乘流返回主世界瀑布顶"
        : "沉星核心尚未苏醒：先解开东、西、北三处封印";
    }
    return "";
  }

  return {
    group: realmGroup,
    reflectionWater: lakeMesh,
    setModels,
    store,
    hud,
    isActive: () => active,
    getContextualPrompt,

    findInteraction(playerPos) {
      if (!active) return null;
      if (raftCtrl.isPiloting()) {
        const r = raftCtrl.getActiveRaft();
        return { label: "离开浮舟（[Q] 遥控水位）", anchor: [r.x, r.mesh.position.y + 1.1, r.z] };
      }
      if (carryingEastCore && playerPos.distanceTo(eastAltarPos) <= 3.6) {
        return { label: "放入光核连通水脉", anchor: [eastAltarPos.x, eastAltarPos.y + 1.0, eastAltarPos.z] };
      }
      for (const s of sluiceSteles) {
        if (playerPos.distanceTo(s.pos) <= 3.2) {
          return { label: "切换全局水位", anchor: [s.pos.x, s.pos.y + 1.4, s.pos.z] };
        }
      }
      const nearRaft = raftCtrl.findBoardableRaft(playerPos.x, playerPos.y, playerPos.z);
      if (nearRaft) {
        return { label: "登上浮舟掌舵", anchor: [nearRaft.x, nearRaft.mesh.position.y + 1.1, nearRaft.z] };
      }
      for (const m of mirrors) {
        if (playerPos.distanceTo(m.pivot.position) <= 3.2) {
          return { label: "旋转古石镜（+15°）", anchor: [m.pivot.position.x, m.pivot.position.y + 1.5, m.pivot.position.z] };
        }
      }
      if (!store.state.sealsUnlocked.eastTide && !carryingEastCore && playerPos.distanceTo(eastCoreMesh.position) <= 2.8) {
        return { kind: "pickup", label: "拾取 湖底光核", anchor: [eastCoreMesh.position.x, eastCoreMesh.position.y + 0.8, eastCoreMesh.position.z] };
      }
      if (!store.state.sealsUnlocked.northEcho && playerPos.distanceTo(focalRingPos) <= 3.6) {
        const primed = Date.now() < echoPrimedUntil;
        return {
          label: primed ? "叠敲回声共鸣（第二音 A）" : "敲响回声石环（第一音 D）",
          anchor: [focalRingPos.x, focalRingPos.y + 1.4, focalRingPos.z],
        };
      }
      if (!sunkenReverseSwitchHit && store.state.waterLevel === 0 && playerPos.distanceTo(sunkenSwitchPos) <= 2.8) {
        return { label: "触动湖底暗纹机关", anchor: [sunkenSwitchPos.x, sunkenSwitchPos.y + 0.8, sunkenSwitchPos.z] };
      }
      if (store.state.starChamberOpened && !astrolabeSolved && playerPos.distanceTo(astrolabe.group.position) <= 3.8) {
        return { label: "旋转星盘校准星轨", anchor: [astrolabe.group.position.x, astrolabe.group.position.y + 1.2, astrolabe.group.position.z] };
      }
      if (store.state.climaxCompleted && isNearStarCore(playerPos)) {
        return { label: "触碰沉星核心返回瀑布顶", anchor: [starCoreWorldPos.x, starCoreWorldPos.y, starCoreWorldPos.z] };
      }
      if (Math.hypot(playerPos.x, playerPos.z - 35.5) <= 3.8 && playerPos.y <= 6.5) {
        return { label: "穿过水帘返回溪谷", anchor: [0, 3.8, 35.5] };
      }
      return null;
    },

    enter(playerPos) {
      if (active) return;
      active = true;
      waterVeilTimer = 1.4;
      store.unlockEntrance();
      if (mainWorldGroup) mainWorldGroup.visible = false;
      realmGroup.visible = true;
      prevSceneFog = scene.fog;
      srAtmosphereLights = applySecretRealmAtmosphere(scene);
      hud.show();
      v11Hud.show();
      hud.showToast("已进入沉星镜渊：沿顶部 360° 罗盘解开东、西、北三道水脉封印", 4800);
      playerPos.copy(REALM_ANCHORS.entry_ledge);
      onRealmToggle?.(true, store.state);
    },

    exit(playerPos, returnToWaterfallTop = false) {
      if (!active) return;
      active = false;
      realmGroup.visible = false;
      hud.hide();
      v11Hud.hide();
      if (srAtmosphereLights) {
        scene.remove(srAtmosphereLights.hemi, srAtmosphereLights.skyShaft, srAtmosphereLights.warmFill);
        srAtmosphereLights = null;
      }
      scene.fog = prevSceneFog;
      if (mainWorldGroup) mainWorldGroup.visible = true;
      onRealmToggle?.(false, { returnToWaterfallTop, state: store.state });
    },

    cycleWaterLevelRemote(playerPos) {
      if (!active) return null;
      const nearStele = sluiceSteles.some((s) => playerPos.distanceTo(s.pos) <= 12.0);
      const canV11 = v11Engine.canControlWater(playerPos, true);
      if (!raftCtrl.isPiloting() && !nearStele && !canV11 && !store.state.sealsUnlocked.eastTide) return null;
      const next = (store.state.waterLevel + 1) % 3;
      store.setWaterLevel(next);
      v11Engine.waterLevel = next;
      notify(`水位切换至：${["低水位（露出湖底）", "中水位（对齐光镜）", "高水位（浮舟登顶）"][next]}`);
      return { type: "sluice", level: next };
    },

    rescueToMidBridge(onTeleport) {
      if (!active) return false;
      raftCtrl.activeRaftId = null;
      onTeleport?.(REALM_ANCHORS.entry_ledge);
      notify("已乘水脉返回中层石桥");
      return true;
    },

    interact(playerPos) {
      if (!active) return null;
      if (raftCtrl.isPiloting()) {
        const res = raftCtrl.toggleBoard(playerPos.x, playerPos.y, playerPos.z);
        notify("已离开浮舟");
        return { type: "raft-disembark", ...res };
      }
      if (carryingEastCore && playerPos.distanceTo(eastAltarPos) <= 3.6) {
        carryingEastCore = false;
        store.unlockSeal("eastTide");
        v11Engine.seals.east = true;
        v11Engine.remoteTideUnlocked = true;
        notify("东侧潮汐水脉已连通！已解锁 [Q] 随身远程控水");
        return { type: "east-seal-unlock" };
      }
      for (const s of sluiceSteles) {
        if (playerPos.distanceTo(s.pos) <= 3.2) {
          const next = (store.state.waterLevel + 1) % 3;
          store.setWaterLevel(next);
          notify(`水位切换至：${["低水位（露出湖底）", "中水位（对齐光镜）", "高水位（浮舟登顶）"][next]}`);
          return { type: "sluice", level: next };
        }
      }
      const boardRes = raftCtrl.toggleBoard(playerPos.x, playerPos.y, playerPos.z);
      if (boardRes) {
        notify("已登上浮舟：WASD 自由划船，按 [Q] 可遥控水位升降，按 [E] 下船");
        return { type: "raft-board", ...boardRes };
      }
      for (const m of mirrors) {
        if (playerPos.distanceTo(m.pivot.position) <= 3.2) {
          store.rotateMirror(m.id, 15);
          return { type: "mirror", mirrorId: m.id, angle: store.state.mirrorAngles[m.id] };
        }
      }
      if (!store.state.sealsUnlocked.eastTide && !carryingEastCore && playerPos.distanceTo(eastCoreMesh.position) <= 2.8) {
        carryingEastCore = true;
        eastCoreMesh.visible = false;
        notify("已拾取湖底光核：沿湖底石阶或乘东区气旋送至东侧高台祭坛");
        return { type: "east-core-pickup" };
      }
      if (!store.state.sealsUnlocked.northEcho && playerPos.distanceTo(focalRingPos) <= 3.6) {
        const primed = Date.now() < echoPrimedUntil;
        const midi = primed ? 69 : 62;
        echoRingStartMs = performance.now();
        v11Engine.triggerNorthEcho(playerPos, Date.now());
        const res = this.onHandpanNote(midi, playerPos);
        if (res?.status === "echo-primed") {
          echoPrimedUntil = Date.now() + 2600;
        } else if (res?.status === "chord-unlocked" || res?.status === "off-beat") {
          echoPrimedUntil = 0;
          if (res?.status === "chord-unlocked") v11Engine.seals.north = true;
        }
        return { type: "echo-strike", midi, result: res };
      }
      if (!sunkenReverseSwitchHit && store.state.waterLevel === 0 && playerPos.distanceTo(sunkenSwitchPos) <= 2.8) {
        sunkenReverseSwitchHit = true;
        notify("湖底隐藏暗纹机关已触发");
        tryOpenStarChamber();
        return { type: "sunken-switch" };
      }
      if (store.state.starChamberOpened && !astrolabeSolved && playerPos.distanceTo(astrolabe.group.position) <= 3.8) {
        const idx = astrolabeSteps.findIndex((s) => s !== 0);
        if (idx >= 0) {
          astrolabeSteps[idx] = (astrolabeSteps[idx] + 1) % 4;
          if (astrolabeSteps.every((s) => s === 0)) {
            astrolabeSolved = true;
            notify("三环浑天星盘已对齐！星图密室共鸣解锁");
            onClimaxReward?.();
          } else {
            notify(`已校准第 ${idx + 1} 环星轨`);
          }
          return { type: "astrolabe", ring: idx, solved: astrolabeSolved, steps: [...astrolabeSteps] };
        }
      }
      if (store.state.climaxCompleted && isNearStarCore(playerPos)) {
        this.exit(playerPos, true);
        return { type: "climax-return" };
      }
      if (Math.hypot(playerPos.x, playerPos.z - 35.5) <= 3.8 && playerPos.y <= 6.5) {
        this.exit(playerPos, false);
        return { type: "exit-portal" };
      }
      return null;
    },

    constrainPosition(x, z, currentY = 0) {
      if (!active) return { x, z };
      // Prevent walking through the hollow central tower shaft while climbing the spiral stairs,
      // while allowing free movement across the solid top crown deck (y >= 14.8).
      if (currentY >= -3.0 && currentY < 14.8) {
        const r = Math.hypot(x, z);
        if (r < TOWER_SHAFT_COLLIDER_RADIUS) {
          if (r < 0.001) return { x: TOWER_SHAFT_COLLIDER_RADIUS, z: 0 };
          const scale = TOWER_SHAFT_COLLIDER_RADIUS / r;
          return { x: x * scale, z: z * scale };
        }
      }
      return { x, z };
    },

    sampleFloorY(x, z, currentY = Infinity) {
      if (!active) return null;
      let best = null;
      const consider = (y) => {
        if (y === null || y === undefined) return;
        if (y <= currentY + 1.1 && (best === null || y > best)) best = y;
      };
      consider(mistCtrl.sampleSolidFloorY(x, z));
      for (const ramp of V11_WALKABLE_RAMPS) {
        const dx = ramp.to.x - ramp.from.x;
        const dz = ramp.to.z - ramp.from.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((x - ramp.from.x) * dx + (z - ramp.from.z) * dz) / lenSq));
        const px = ramp.from.x + dx * t;
        const pz = ramp.from.z + dz * t;
        if (Math.hypot(x - px, z - pz) <= (ramp.width ?? 3.6) * 0.55) {
          consider(ramp.from.y + (ramp.to.y - ramp.from.y) * t);
        }
      }
      for (const raft of rafts) {
        if (Math.abs(x - raft.position.x) <= 1.85 && Math.abs(z - raft.position.z) <= 1.25) {
          consider(raft.position.y + 0.2);
        }
      }
      // Central Star Temple: solid top crown deck (y = 15.9) & tiered base plinths (y = 0.2, -1.8)
      const centerR = Math.hypot(x, z);
      if (centerR <= TOWER_CROWN_RADIUS) consider(TOWER_CROWN_Y);
      if (centerR <= 5.8) consider(0.2);
      if (centerR <= 7.2) consider(-1.8);
      for (const step of spiralSteps) {
        if (step.position.y > -2.0 && Math.hypot(x - step.position.x, z - step.position.z) <= 1.95) {
          consider(step.position.y + 0.18);
        }
      }
      // Static terraces, causeways, anchors, star chamber & cavern floor
      if (Math.hypot(x, z - 21.5) <= 7.2 || (Math.abs(x) <= 3.8 && z >= 18 && z <= 36.5)) {
        consider(2.6);
      }
      if (Math.abs(x) <= 2.4 && z >= -36 && z <= -18) {
        consider(1.4);
      }
      if (Math.hypot(x, z - 39) <= 6.2) {
        consider(9.0);
      }
      // East Lakebed Return Ramp (x: 32 -> 24, z: 0.2..3.8, y: -4.0 -> 1.0)
      if (x >= 23.5 && x <= 32.6 && z >= 0.2 && z <= 3.8) {
        const rampT = Math.max(0, Math.min(1, (32.2 - x) / 8.2));
        consider(-4.0 + rampT * 5.0);
      }
      // East Dock to High Altar Switchback Stairs (x: 15.5 -> 24.5, z: -4.8..-1.6, y: 1.0 -> 7.4)
      if (x >= 15.5 && x <= 24.5 && z >= -4.8 && z <= -1.6) {
        const stairT = Math.max(0, Math.min(1, (x - 15.8) / 8.2));
        consider(1.0 + stairT * 6.4);
      }
      // High East Altar Terrace (24, 7.4, 2) & connecting walkway
      if (Math.hypot(x - 24, z - 2) <= 4.4 || (x >= 22.2 && x <= 25.8 && z >= -3.6 && z <= 2.4)) {
        consider(7.4);
      }
      for (const anchor of Object.values(REALM_ANCHORS)) {
        if (Math.hypot(x - anchor.x, z - anchor.z) <= 3.8) consider(anchor.y);
      }
      if (Math.hypot(x, z) <= 66) {
        consider(-4.0);
      }
      return best;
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
      const onFocal = playerPos.distanceTo(focalRingPos) <= 3.4;
      const res = echoPuzzle.onNotePlayed(midi, onFocal);
      if (res.status === "echo-primed") notify("回声正在洞壁反射…1.2 秒后叠敲 A 音形成五度和弦！");
      if (res.status === "chord-unlocked") {
        this.spawnSonarPulse(focalRingPos, 0xffd166);
        store.unlockSeal("northEcho");
        notify("北侧回声封印已震碎！");
      }
      return res;
    },

    update(dt, clock, { playerPos, lanternOn, onTeleport, camera, raftInput }) {
      if (!active) return { fade01: 0, surgeWarning01: 0, oil01: 1, windPushZ: 0 };
      if (camera) {
        camera.updateMatrixWorld();
        pillarCompactor.update(camera);
        crystalCompactor.update(camera);
      }

      backdropMat.uniforms.uTime.value = clock;
      sporeMat.uniforms.uTime.value = clock;
      curtainMat.uniforms.uTime.value = clock;
      mistRingMat.uniforms.uTime.value = clock;
      skylightMat.uniforms.uTime.value = clock;
      beaconMat.uniforms.uTime.value = clock;
      beamMat.uniforms.uTime.value = clock;
      windRibbonMat.uniforms.uTime.value = clock;
      lakeMat.uniforms.uTime.value = clock;
      dropletMat.uniforms.uTime.value = clock;

      const prevY = waterCtrl.currentY;
      waterCtrl.update(dt, clock);
      srLookdevUniforms.uWaterLevelY.value = waterCtrl.currentY;
      srLookdevUniforms.uTime.value = clock;
      luminousCrystalMat.uniforms.uTime.value = clock;
      sporeField.update(clock);
      v11Engine.waterLevel = store.state.waterLevel;
      v11Engine.seals.east = store.state.sealsUnlocked.eastTide;
      v11Engine.seals.west = store.state.sealsUnlocked.westMist;
      v11Engine.seals.north = store.state.sealsUnlocked.northEcho;
      if (store.state.sealsUnlocked.eastTide) v11Engine.remoteTideUnlocked = true;
      const riderPos = raftCtrl.update(dt, clock, waterCtrl.currentY, raftInput || {});
      if (Math.abs(waterCtrl.currentY - prevY) > 0.02) refreshLightBeams();

      sealRings.forEach((ring, i) => {
        ring.rotation.z += dt * (0.25 + i * 0.12) * (i % 2 === 0 ? 1 : -1);
      });
      armillaryGroup.rotation.y += dt * 0.45;
      starCoreMesh.rotation.y += dt * 0.8;
      eastCoreMesh.rotation.y += dt * 1.6;

      const mist = mistCtrl.update(dt, playerPos, lanternOn, clock);
      windRibbonMat.uniforms.uDarkReveal.value = mist.darkReveal01;
      windRibbonMat.uniforms.uWindStrength.value = mist.windStrength;

      for (const b of braziers) {
        if (playerPos.distanceTo(b.mesh.position) < 2.6) {
          if (store.lightBrazier(b.id)) notify("已点燃古石火盆（存档点 + 补满灯油）");
          mistCtrl.refillOil();
        }
      }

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

      const surge = store.tickSurge(dt);
      lakeMat.uniforms.uSurgeIntensity.value = surge.warning01;
      surgeVfx.update(clock, surge.phase, surge.warning01, surge.waveProgress, waterCtrl.currentY);

      const echoAgeSec = (performance.now() - echoRingStartMs) / 1000;
      const echoProgress01 = echoAgeSec >= 0 && echoAgeSec <= 1.6 ? echoAgeSec / 1.2 : -1;
      v11World.update(dt, clock, {
        waterLevelY: waterCtrl.currentY,
        surgePhase: surge.phase,
        surgeProgress01: surge.waveProgress,
        northBeamEnergized: store.state.sealsUnlocked.westMist || v11Engine.seals.west,
        echoProgress01,
      });
      if (camera) {
        camera.getWorldDirection(v11CamForward);
        v11Hud.update({ camPos: camera.position, camForward: v11CamForward, engine: v11Engine });
      }
      const v11Current = sampleV11CurrentAt(playerPos.x, playerPos.z, {
        waterLevel: store.state.waterLevel,
        surgeActive: surge.phase === "surge",
      });

      const inSafeAlcove = respawnCtrl.isProtectedInAlcove(playerPos);
      if (surge.phase === "surge") {
        const waveX = surgeVfx.waveGroup.position.x;
        const hitByWave = playerPos.x > 22 && playerPos.y < -2.0
          && Math.abs(playerPos.x - waveX) < 2.6
          && !inSafeAlcove;
        if (hitByWave) {
          if (carryingEastCore) {
            carryingEastCore = false;
            eastCoreMesh.visible = true;
          }
          notify("被地下激流冲回中庭！下次听到预警请躲入发光的暖色避水石拱");
          respawnCtrl.trigger("entry_ledge");
        }
      }

      if (playerPos.y < -7.5) respawnCtrl.trigger(store.state.lastSafeAnchor);

      const countdown = surge.phase === "warning"
        ? Math.max(0, SURGE_CONFIG.cycleSec - store.state.surgeTimer)
        : 0;
      hud.update({
        state: store.state,
        promptText: getContextualPrompt(playerPos),
        surgePhase: surge.phase,
        surgeCountdownSec: countdown,
        carryingCore: carryingEastCore,
        inSafeAlcove,
        inLakebed: playerPos.y < -1.5,
      });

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
          backdropMat.uniforms.uClimax.value = rise01;
          lakeMat.uniforms.uClimaxGlow.value = rise01;
          dropletMat.uniforms.uIntensity.value = rise01;
          spiralSteps.forEach((step, idx) => {
            const local01 = Math.max(0, Math.min(1, (rise01 * 1.4) - (idx / spiralSteps.length) * 0.4));
            step.position.y = -6.0 + (step.userData.targetY + 6.0) * local01;
          });
        }
        if (climaxTime >= 8.0) {
          store.completeClimax();
          notify("天窗已开！沿螺旋石阶登上塔顶触碰沉星核心");
          onClimaxReward?.();
        }
      } else if (store.state.climaxCompleted) {
        backdropMat.uniforms.uClimax.value = 1.0;
        lakeMat.uniforms.uClimaxGlow.value = 1.0;
        dropletMat.uniforms.uIntensity.value = 1.0;
        skylightRay.visible = true;
        dropletMesh.visible = true;
        for (const step of spiralSteps) {
          step.position.y = step.userData.targetY;
        }
      }

      const fade01 = respawnCtrl.update(dt, (target) => onTeleport?.(target));
      starFishSchool.update(clock, waterCtrl.currentY);
      lakeMist.update(clock, waterCtrl.currentY);
      astrolabe.rings.forEach((r, i) => {
        const targetRot = (astrolabeSteps[i] * Math.PI) / 2;
        r.rotation.z += (targetRot - r.rotation.z) * Math.min(1, dt * 6);
      });
      astrolabe.heart.rotation.y = clock * 1.1;
      floatingMarkers.forEach((m, i) => {
        m.rotation.y = clock * 1.8 + i;
        m.position.y += Math.sin(clock * 3.0 + i) * 0.0025;
      });
      let updraftLiftY = 0;
      updrafts.forEach((u, idx) => {
        const activeVortex = idx !== 3 || store.areAllSealsUnlocked();
        u.setActive(activeVortex);
        if (activeVortex) {
          u.update(clock);
          const horiz = Math.hypot(playerPos.x - u.pos.x, playerPos.z - u.pos.z);
          const relY = playerPos.y - u.pos.y;
          if (horiz <= u.radius && relY >= -0.5 && relY <= u.height) {
            updraftLiftY = Math.max(updraftLiftY, 6.8 * (1 - Math.max(0, relY / u.height) * 0.25));
          }
        }
      });
      for (const g of V11_LAKEBED_GEYSERS) {
        const horiz = Math.hypot(playerPos.x - g.x, playerPos.z - g.z);
        if (horiz <= (g.radius ?? 2.4) && playerPos.y >= g.y - 0.5 && playerPos.y <= (g.targetY ?? 2.4) + 1.5) {
          updraftLiftY = Math.max(updraftLiftY, 7.2);
        }
      }
      if (waterVeilTimer > 0) waterVeilTimer = Math.max(0, waterVeilTimer - dt);
      const cameraShake = surge.warning01 * 0.018 + (climaxTime >= 2.3 && climaxTime <= 4.2 ? 0.024 : 0);
      return {
        fade01,
        surgeWarning01: surge.warning01,
        oil01: mist.oil01,
        windPushZ: mist.windPushZ + (v11Current?.z ?? 0) * 0.35,
        cameraShake,
        updraftLiftY,
        waterSurfaceY: waterCtrl.currentY,
        riderPos,
        waterVeil01: waterVeilTimer / 1.4,
      };
    },
  };
}
