/**
 * source/traveler-avatar-v2.js
 * Upgraded "lantern-traveler-v2" avatar factory for AvatarRegistry.
 * - Uses sculpted Blender GLB hero meshes (traveler_v2_cloak/hood/lantern.glb) when available,
 *   with automatic high-craft procedural fallback if GLBs are not yet exported.
 * - Integrates 256px woven linen normalMap, cloth-wave shader, velvet sheen rim,
 *   natural amber-eye blinking, candle flicker & grounded blob shadow.
 */

import * as T from "three";
import { applyGenshinCharacterRim } from "./genshin-camera-and-drs.js";
import {
  createLinenNormalMap,
  EyeBlinkController,
  computeLanternFlicker,
  createBlobShadowMesh,
  applyTravelerV2Shader,
} from "./traveler-avatar-v2-shader.js";

export const TRAVELER_V2_PALETTES = {
  pine: { cloak: 0x4b635b, accent: 0xe6dac5, gold: 0xc9a86a, jade: 0x9fc2a8, rim: 0xdff5ea },
  dusk: { cloak: 0x5c5070, accent: 0xe7e3ec, gold: 0xd4b375, jade: 0xc98b88, rim: 0xefe3ff },
  tea: { cloak: 0xd5ccb9, accent: 0x566c5c, gold: 0xc29e5a, jade: 0x8bb39a, rim: 0xfff8e6 },
  amber: { cloak: 0x99583c, accent: 0xefe1ca, gold: 0xd9b66c, jade: 0x8cb8a2, rim: 0xffe4c4 },
  moonlake: { cloak: 0x47657d, accent: 0xe6edf2, gold: 0xd2b172, jade: 0x96c4be, rim: 0xd8f1ff },
  maple: { cloak: 0x70523c, accent: 0xebe0ca, gold: 0xd4ad66, jade: 0x9bb59c, rim: 0xffe9d2 },
};

let sharedLinenNormal = null;
function getLinenNormal() {
  if (!sharedLinenNormal && typeof document !== "undefined") {
    sharedLinenNormal = createLinenNormalMap(256, 1.9);
  }
  return sharedLinenNormal;
}

export function createTravelerAvatarV2({
  appearance = {},
  tier = "standard",
  models = null, // Optional preloaded GLB map from model-kit.js
  lit: initialLit = true,
  seed = 0.42,
} = {}) {
  const root = new T.Group();
  root.name = "traveler-avatar-v2";

  const bodyGroup = new T.Group();
  bodyGroup.name = "traveler-body";
  root.add(bodyGroup);

  const pal = TRAVELER_V2_PALETTES[appearance.paletteId] ?? TRAVELER_V2_PALETTES.pine;

  const sharedUniforms = {
    uTime: { value: 0 },
    uWalkPhase: { value: 0 },
    uWalkSpeed: { value: 0 },
    uSitBlend: { value: 0 },
    uLowerOnly: { value: 0 },
    uBlink01: { value: 0 },
    uUnlitMix: { value: initialLit ? 0 : 1 },
    uPrimaryColor: { value: new T.Color(pal.cloak) },
    uAccentColor: { value: new T.Color(pal.accent) },
    uGoldColor: { value: new T.Color(pal.gold) },
    uJadeColor: { value: new T.Color(pal.jade) },
    uRimTint: { value: new T.Color(pal.rim) },
  };

  const travelerMat = applyGenshinCharacterRim(
    applyTravelerV2Shader(
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.84,
        metalness: 0.04,
        normalMap: getLinenNormal(),
        normalScale: new T.Vector2(0.55, 0.55),
        vertexColors: true,
      }),
      sharedUniforms,
    ),
    { uRimColor: { value: new T.Color(pal.rim) }, uRimStrength: { value: 0.28 }, uRimPower: { value: 3.2 } },
  );
  travelerMat.userData.travelerUniforms = sharedUniforms;

  // 1. Cloak & Capelet (Sculpted GLB or procedural pleated fallback)
  let cloakObj;
  if (models?.traveler_v2_cloak) {
    cloakObj = models.traveler_v2_cloak.clone(true);
    cloakObj.traverse((o) => {
      if (o.isMesh) {
        o.material = travelerMat;
        o.castShadow = false;
      }
    });
  } else {
    const cloakGeo = new T.CylinderGeometry(0.24, 0.52, 1.24, 24, 10, true);
    cloakGeo.translate(0, 0.76, 0);
    // Assign UV.x = 0.08 (embroidered cloak zone) & soft vertex color
    const uv = cloakGeo.attributes.uv;
    const colors = new Float32Array(uv.count * 3).fill(1);
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.08);
    cloakGeo.setAttribute("color", new T.BufferAttribute(colors, 3));
    cloakObj = new T.Mesh(cloakGeo, travelerMat);
  }
  cloakObj.name = "traveler-cloak";
  bodyGroup.add(cloakObj);

  // 2. Sculpted Hood Pivot & Eyes
  // Both traveler_v2_hood.glb and the procedural cowl are authored facing +Z,
  // while the body/lantern/boots face -Z; rotate inner visual 180 deg to align.
  const hoodPivot = new T.Group();
  hoodPivot.name = "traveler-hood-pivot";
  hoodPivot.position.set(0, 1.44, 0);
  bodyGroup.add(hoodPivot);

  const hoodVisual = new T.Group();
  hoodVisual.name = "traveler-hood-visual";
  hoodVisual.rotation.y = Math.PI;
  hoodPivot.add(hoodVisual);

  if (models?.traveler_v2_hood) {
    const hoodObj = models.traveler_v2_hood.clone(true);
    hoodObj.traverse((o) => {
      if (o.isMesh) {
        o.material = travelerMat;
        o.castShadow = false;
      }
    });
    hoodVisual.add(hoodObj);
  } else {
    // Watertight front-facing cowl hood matching the approved 3D preview (zero top gap)
    const hoodRadius = 0.25;
    const openTheta = Math.PI * 0.31;
    const rimZ = Math.cos(openTheta) * hoodRadius;
    const rimR = Math.sin(openTheta) * hoodRadius;

    const assignZone = (geo, zoneX) => {
      const uv = geo.attributes.uv;
      const colors = new Float32Array(uv.count * 3).fill(1);
      for (let i = 0; i < uv.count; i++) uv.setX(i, zoneX);
      geo.setAttribute("color", new T.BufferAttribute(colors, 3));
      return geo;
    };

    const hoodGeo = assignZone(
      new T.SphereGeometry(hoodRadius, 28, 20, 0, Math.PI * 2, openTheta, Math.PI - openTheta),
      0.22,
    );
    hoodGeo.rotateX(Math.PI / 2);
    const hoodMesh = new T.Mesh(hoodGeo, travelerMat);
    hoodMesh.position.set(0, 0.145, 0);
    hoodVisual.add(hoodMesh);

    const rimMesh = new T.Mesh(assignZone(new T.TorusGeometry(rimR, 0.014, 10, 32), 0.78), travelerMat);
    rimMesh.position.set(0, 0.145, rimZ);
    hoodVisual.add(rimMesh);

    const faceGeo = assignZone(new T.SphereGeometry(0.222, 22, 16), 0.95);
    const faceMesh = new T.Mesh(faceGeo, new T.MeshBasicMaterial({ color: 0x0b0e12 }));
    faceMesh.position.set(0, 0.145, -0.015);
    hoodVisual.add(faceMesh);

    const eyeMat = new T.MeshBasicMaterial({ color: 0xffc864 });
    for (const ex of [-0.058, 0.058]) {
      const eyeMesh = new T.Mesh(assignZone(new T.TorusGeometry(0.025, 0.0085, 8, 14, Math.PI), 0.99), eyeMat);
      eyeMesh.position.set(ex, 0.155, 0.208);
      hoodVisual.add(eyeMesh);
    }
  }

  // 3. Staff Arm Pivot + Pagoda Lantern with Candle Flicker
  const armPivot = new T.Group();
  armPivot.name = "traveler-lantern-arm";
  armPivot.position.set(0.35, 1.18, -0.06);
  bodyGroup.add(armPivot);

  const lanternSwingPivot = new T.Group();
  lanternSwingPivot.position.set(0.08, -0.06, -0.33);
  armPivot.add(lanternSwingPivot);

  const lanternPaperMat = new T.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: new T.Color(0xffb457),
    emissiveIntensity: 1.45,
    roughness: 0.4,
  });

  if (models?.traveler_v2_lantern) {
    const lanternObj = models.traveler_v2_lantern.clone(true);
    lanternObj.traverse((o) => {
      if (o.isMesh && o.name.toLowerCase().includes("paper")) {
        o.material = lanternPaperMat;
      }
      o.castShadow = false;
    });
    lanternSwingPivot.add(lanternObj);
  } else {
    const paperMesh = new T.Mesh(new T.CylinderGeometry(0.09, 0.08, 0.2, 6), lanternPaperMat);
    paperMesh.position.y = -0.14;
    lanternSwingPivot.add(paperMesh);
  }

  // 4. Instanced Boots (1 Draw Call)
  const bootGeo = new T.CapsuleGeometry(0.065, 0.14, 6, 10);
  const bootMat = new T.MeshStandardMaterial({ color: 0x4a3528, roughness: 0.78 });
  const bootsMesh = new T.InstancedMesh(bootGeo, bootMat, 2);
  bootsMesh.castShadow = false;
  root.add(bootsMesh);

  // 5. Ground Contact Blob Shadow
  const blobShadow = createBlobShadowMesh();
  root.add(blobShadow);

  // Animation state
  const blinkCtrl = new EyeBlinkController(seed);
  const bootDummy = new T.Object3D();
  let time = 0;
  let walkPhase = 0;
  let sitBlend = 0;
  let chimeTimer = 0;
  let waveTimer = 0;
  let viewMode = "world";
  let isLit = Boolean(initialLit);
  let unlitMix = isLit ? 0 : 1;

  return {
    root,
    setAppearance(next = {}) {
      const nextPal = TRAVELER_V2_PALETTES[next.paletteId] ?? TRAVELER_V2_PALETTES.pine;
      sharedUniforms.uPrimaryColor.value.setHex(nextPal.cloak);
      sharedUniforms.uAccentColor.value.setHex(nextPal.accent);
      sharedUniforms.uGoldColor.value.setHex(nextPal.gold);
      sharedUniforms.uJadeColor.value.setHex(nextPal.jade);
      sharedUniforms.uRimTint.value.setHex(nextPal.rim);
    },
    setVisibilityMode(mode = "world") {
      viewMode = mode;
      root.visible = mode !== "hidden";
      sharedUniforms.uLowerOnly.value = mode === "first-person-lower" ? 1 : 0;
      hoodPivot.visible = mode === "world";
      armPivot.visible = mode === "world";
      cloakObj.visible = mode === "world";
      bootsMesh.visible = mode === "world";
    },
    setLit(lit = true) {
      isLit = Boolean(lit);
    },
    triggerChime() {
      chimeTimer = 1.15;
    },
    triggerWave() {
      waveTimer = 1.0;
    },
    update(dt, state = {}) {
      const speed = Math.max(0, state.speed ?? 0);
      const sitting = state.pose === "sit";
      const reduced = Boolean(state.reducedMotion);
      time += dt;

      if (!reduced) {
        walkPhase += dt * (2.6 + speed * 2.1);
      }
      sitBlend += ((sitting ? 1 : 0) - sitBlend) * (1 - Math.exp(-dt * 8));

      // First-person-lower visibility gating
      if (viewMode === "first-person-lower") {
        const showLower = sitting || (state.pitch ?? 0) < -0.45;
        cloakObj.visible = showLower;
        bootsMesh.visible = showLower;
      }

      // Smooth lit/unlit transition
      unlitMix += (Number(!isLit) - unlitMix) * (1 - Math.exp(-Math.max(0, dt) * 10));
      sharedUniforms.uUnlitMix.value = unlitMix;

      // Uniforms for cloth-wave & blinking eyes
      sharedUniforms.uTime.value = time;
      sharedUniforms.uWalkPhase.value = walkPhase;
      sharedUniforms.uWalkSpeed.value = speed;
      sharedUniforms.uSitBlend.value = sitBlend;
      sharedUniforms.uBlink01.value = reduced ? 0 : blinkCtrl.update(dt);

      // Breathing & walk bob
      const bob = reduced ? 0 : (Math.sin(time * 2.1) * 0.014 + Math.abs(Math.sin(walkPhase)) * Math.min(0.055, speed * 0.018));
      bodyGroup.position.y = bob - sitBlend * 0.42;
      hoodPivot.rotation.y = reduced ? 0 : Math.sin(time * 0.75) * 0.08;

      // Lantern swing lag + organic candle flicker
      if (chimeTimer > 0) chimeTimer = Math.max(0, chimeTimer - dt);
      if (waveTimer > 0) waveTimer = Math.max(0, waveTimer - dt);
      const chimeBoost = chimeTimer > 0 ? Math.sin((chimeTimer / 1.15) * Math.PI) : 0;
      lanternPaperMat.emissiveIntensity = 1.45 * computeLanternFlicker(time, chimeBoost);

      const swing = reduced ? 0 : Math.sin(walkPhase - 0.8) * Math.min(0.28, speed * 0.08) + Math.sin(time * 1.9) * 0.04;
      lanternSwingPivot.rotation.x = swing;
      armPivot.rotation.x = -chimeBoost * 0.65 - (waveTimer > 0 ? 0.9 : 0);
      armPivot.rotation.z = waveTimer > 0 ? Math.sin(waveTimer * 18) * 0.35 : 0;

      // Instanced boots stepping
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1;
        const step = reduced || sitting ? 0 : Math.sin(walkPhase + side * Math.PI) * Math.min(0.18, speed * 0.055);
        const lift = reduced || sitting ? 0 : Math.max(0, Math.cos(walkPhase + side * Math.PI)) * Math.min(0.09, speed * 0.025);
        bootDummy.position.set(sign * 0.13, 0.11 + lift, step - sitBlend * 0.24);
        bootDummy.rotation.set(sitBlend * 0.9 - step * 1.4, 0, 0);
        bootDummy.updateMatrix();
        bootsMesh.setMatrixAt(side, bootDummy.matrix);
      }
      bootsMesh.instanceMatrix.needsUpdate = true;

      // Ground contact blob shadow
      const clearance = state.grounded === false ? Math.max(0.2, state.groundClearance ?? 0.6) : 0;
      blobShadow.userData.updateShadow(clearance, sitBlend);
    },
    dispose() {
      travelerMat.dispose();
      lanternPaperMat.dispose();
      bootGeo.dispose();
      bootMat.dispose();
      blobShadow.geometry.dispose();
      blobShadow.material.dispose();
    },
  };
}
