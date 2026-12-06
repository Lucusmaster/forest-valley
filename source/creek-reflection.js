import { Matrix4 } from "three";
import { waterLevel } from "./terrain.js";
import { AmortizedWaterReflectionRig } from "./genshin-water-reflection.js";

// Zero-double-render amortized 6-frame cubemap probe replacing Three.js Reflector.
// Eliminates full-scene planar re-render stalls & iGPU TDR white screens at Moon Lake Pavilion.
export function createCreekReflection(renderer, mobile) {
  const rig = new AmortizedWaterReflectionRig(renderer, {
    cubeResolution: mobile ? 64 : 128,
    excludedLayers: [6],
  });
  const matrix = new Matrix4();
  const ready = { value: 0 };
  let enabled = true;
  let skipMeshes = [];
  let skipPrev = new Uint8Array(0);
  let bakedFaces = 0;

  return {
    texture: rig.envTexture,
    envTexture: rig.envTexture,
    isCubeReflection: true,
    matrix,
    ready,
    setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) ready.value = 0;
    },
    setCadence() {},
    setSkipMeshes(meshes) {
      skipMeshes = Array.isArray(meshes) ? meshes.filter(Boolean) : [];
      if (skipPrev.length < skipMeshes.length) skipPrev = new Uint8Array(skipMeshes.length);
    },
    addSkipMeshes(meshes) {
      if (!Array.isArray(meshes) || !meshes.length) return;
      for (const m of meshes) if (m) skipMeshes.push(m);
      if (skipPrev.length < skipMeshes.length) skipPrev = new Uint8Array(skipMeshes.length);
    },
    removeSkipMeshes(meshes) {
      if (meshes?.length) skipMeshes = skipMeshes.filter(mesh => !meshes.includes(mesh));
    },
    resize() {},
    update(scene, camera, water, time, rainIntensity = 0) {
      if (!enabled) {
        ready.value = 0;
        return;
      }
      water.visible = false;
      const skipCount = skipMeshes.length;
      for (let i = 0; i < skipCount; i++) {
        const m = skipMeshes[i];
        skipPrev[i] = m.visible ? 1 : 0;
        if (m.visible) m.visible = false;
      }
      try {
        const updated = rig.update(scene, camera, {
          sunAngleRad: time * 0.002,
          rainIntensity,
          waterLevel,
          nowMs: performance.now(),
        });
        if (updated) {
          bakedFaces = Math.min(6, bakedFaces + 1);
          if (bakedFaces >= 6) ready.value = 1;
        }
      } finally {
        for (let i = 0; i < skipCount; i++) {
          if (skipPrev[i]) skipMeshes[i].visible = true;
        }
        water.visible = true;
      }
    },
    dispose() {
      rig.dispose();
    },
  };
}
