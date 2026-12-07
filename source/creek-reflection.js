import { waterLevel } from "./terrain.js";
import { RealtimePlanarWaterRig } from "./genshin-water-reflection.js";

// The desktop mirror redraws only landmarks on the dedicated reflection layer.
export function createCreekReflection(renderer, mobile) {
  if (mobile) return null;
  const rig = new RealtimePlanarWaterRig(renderer, {
    waterLevel,
    resolutionScale: 0.5,
    maxDimension: 768,
    reflectionFar: 165,
  });
  const ready = { value: 0 };
  let enabled = true;

  return {
    texture: rig.texture,
    matrix: rig.textureMatrix,
    ready,
    setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) ready.value = 0;
    },
    setSkipMeshes() {},
    addSkipMeshes() {},
    removeSkipMeshes() {},
    resize(width, height) {
      rig.resize(width, height);
    },
    update(scene, camera, water, profile) {
      if (!enabled) {
        ready.value = 0;
        return;
      }
      ready.value = rig.render(scene, camera, water, profile) ? 1 : 0;
    },
    dispose() {
      rig.dispose();
    },
  };
}
