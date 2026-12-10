import { waterLevel } from "./terrain.js";
import { Box3, Frustum, Matrix4, Vector4 } from "three";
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
  let cropEnabled = false;
  const frustum = new Frustum(), projection = new Matrix4();
  const bounds = new Box3(), corner = new Vector4(), rectangle = new Vector4();
  const reaches = [];
  let coverage = 1;

  function findVisibleWater(camera, water) {
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    reaches.length = 0;
    if (!water?.visible) return true; // Unknown visibility contract: keep the original render.
    for (const mesh of water.children) {
      if (!mesh.userData.reflectionBounds) {
        reaches.length = 0;
        return true;
      }
      if (!mesh.visible || !mesh.layers.test(camera.layers)) continue;
      for (const box of mesh.userData.reflectionBounds) {
        bounds.copy(box).applyMatrix4(mesh.matrixWorld);
        if (frustum.intersectsBox(bounds)) reaches.push({ box, matrix: mesh.matrixWorld });
      }
    }
    return reaches.length > 0;
  }

  function cropReflection(textureMatrix, width, height) {
    let minU = 1, minV = 1, maxU = 0, maxV = 0;
    for (const { box, matrix } of reaches) {
      // The difference of two unit reflection rays is at most 2. The shader
      // travels at most 5 world units along that difference before sampling.
      bounds.copy(box).applyMatrix4(matrix).expandByScalar(10);
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? bounds.max.x : bounds.min.x,
          i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z, 1);
        corner.applyMatrix4(textureMatrix);
        if (corner.w <= .001) return null;
        minU = Math.min(minU, corner.x / corner.w);
        minV = Math.min(minV, corner.y / corner.w);
        maxU = Math.max(maxU, corner.x / corner.w);
        maxV = Math.max(maxV, corner.y / corner.w);
      }
    }
    // Cover both offset taps (at most .0036 UV) and the bilinear footprint.
    const x = Math.max(0, Math.floor((minU - .004) * width) - 2);
    const y = Math.max(0, Math.floor((minV - .004) * height) - 2);
    const right = Math.min(width, Math.ceil((maxU + .004) * width) + 2);
    const top = Math.min(height, Math.ceil((maxV + .004) * height) + 2);
    if (!reaches.length || right <= x || top <= y || (right - x === width && top - y === height)) return null;
    coverage = (right - x) * (top - y) / (width * height);
    return rectangle.set(x, y, right - x, top - y);
  }

  return {
    texture: rig.texture,
    matrix: rig.textureMatrix,
    ready,
    setCropEnabled(flag) { cropEnabled = flag; },
    getCoverage() { return coverage; },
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
      coverage = 1;
      if (!enabled) {
        ready.value = 0;
        return;
      }
      if (cropEnabled && !findVisibleWater(camera, water)) {
        ready.value = coverage = 0;
        return;
      }
      ready.value = rig.render(scene, camera, water, profile, cropEnabled ? cropReflection : null) ? 1 : 0;
      if (!ready.value) coverage = 0;
    },
    dispose() {
      rig.dispose();
    },
  };
}
