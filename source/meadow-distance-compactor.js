import { DynamicDrawUsage } from "three";
import { queueInstanceBufferUpdate } from "./static-meshes.js";

// The meadow shader collapses every vertex to the instance origin beyond its
// fade distance. Keep an extra movement margin and a float-rounding margin.
const CAMERA_MARGIN = 0.75;
const ROUNDING_MARGIN = 0.03125;
const MATRIX_SIZE = 16;
const COLOR_SIZE = 3;

export function createMeadowDistanceCompactor(mesh, fadeDistance) {
  const matrices = mesh.instanceMatrix;
  const colors = mesh.instanceColor;
  const sourceMatrices = matrices.array.slice();
  const sourceColors = colors?.array.slice();
  const total = mesh.count;
  const slots = new Uint32Array(total);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < total; i++) {
    slots[i] = i;
    const offset = i * MATRIX_SIZE;
    const x = sourceMatrices[offset + 12], z = sourceMatrices[offset + 14];
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  matrices.setUsage(DynamicDrawUsage);
  colors?.setUsage(DynamicDrawUsage);
  const radiusSq = (fadeDistance + CAMERA_MARGIN + ROUNDING_MARGIN) ** 2;
  let anchorX = Infinity, anchorZ = Infinity;

  return function compact(x, z) {
    if ((x - anchorX) ** 2 + (z - anchorZ) ** 2 <= CAMERA_MARGIN ** 2) return;
    anchorX = x;
    anchorZ = z;
    const nearSq = Math.max(minX - x, x - maxX, 0) ** 2 + Math.max(minZ - z, z - maxZ, 0) ** 2;
    if (nearSq > radiusSq) {
      mesh.count = 0;
      return;
    }
    const farSq = Math.max((minX - x) ** 2, (maxX - x) ** 2) +
      Math.max((minZ - z) ** 2, (maxZ - z) ** 2);
    const allInRange = farSq <= radiusSq;
    if (allInRange && mesh.count === total) return;

    let visible = 0, firstChanged = total, lastChanged = -1;
    for (let i = 0; i < total; i++) {
      const offset = i * MATRIX_SIZE;
      if (!allInRange) {
        const dx = sourceMatrices[offset + 12] - x;
        const dz = sourceMatrices[offset + 14] - z;
        if (dx * dx + dz * dz > radiusSq) continue;
      }
      if (slots[visible] !== i) {
        slots[visible] = i;
        const dst = visible * MATRIX_SIZE;
        for (let j = 0; j < MATRIX_SIZE; j++) matrices.array[dst + j] = sourceMatrices[offset + j];
        if (colors) {
          const from = i * COLOR_SIZE, to = visible * COLOR_SIZE;
          for (let j = 0; j < COLOR_SIZE; j++) colors.array[to + j] = sourceColors[from + j];
        }
        firstChanged = Math.min(firstChanged, visible);
        lastChanged = visible;
      }
      visible++;
    }
    mesh.count = visible;
    if (lastChanged >= 0) {
      queueInstanceBufferUpdate(matrices, firstChanged * MATRIX_SIZE, (lastChanged + 1) * MATRIX_SIZE);
      if (colors) queueInstanceBufferUpdate(colors, firstChanged * COLOR_SIZE, (lastChanged + 1) * COLOR_SIZE);
    }
  };
}
