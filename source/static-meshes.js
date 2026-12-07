import { InstancedMesh, Mesh, Matrix4 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function queueInstanceBufferUpdate(attribute, start, end) {
  const range = attribute.updateRanges[0];
  if (range) {
    const first = Math.min(start, range.start);
    range.count = Math.max(end, range.start + range.count) - first;
    range.start = first;
  } else {
    attribute.addUpdateRange(start, end - start);
  }
  attribute.needsUpdate = true;
}

export function freezeLocalTransform(object) {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
}

// Call after mounting a fixed object whose ancestors will stay fixed.
export function freezeWorldTransform(object) {
  freezeLocalTransform(object);
  object.updateWorldMatrix(true, false);
  object.matrixWorldAutoUpdate = false;
}

// Callers select opaque, rigid parts sharing a parent and visibility state.
export function mergeRigidParts(parent, parts, track) {
  const groups = new Map();
  for (const part of parts) {
    const { material, castShadow, receiveShadow, geometry } = part;
    const attributes = Object.keys(geometry.attributes).sort().join(",");
    const key = [material.id, castShadow, receiveShadow, attributes].join("/");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(part);
  }
  for (const group of groups.values()) {
    if (group.length < 2) {
      freezeLocalTransform(group[0]);
      continue;
    }
    const first = group[0];
    let batch;
    if (group.every(part => part.geometry === first.geometry)) {
      batch = new InstancedMesh(first.geometry, first.material, group.length);
      group.forEach((part, index) => {
        part.updateMatrix();
        batch.setMatrixAt(index, part.matrix);
      });
      batch.computeBoundingSphere();
    } else {
      const indexed = group.every(part => part.geometry.index);
      const geometries = group.map(part => {
        part.updateMatrix();
        const source = part.geometry;
        return (!indexed && source.index ? source.toNonIndexed() : source.clone()).applyMatrix4(part.matrix);
      });
      const geometry = mergeGeometries(geometries);
      for (const temporary of geometries) temporary.dispose();
      if (!geometry) continue;
      batch = new Mesh(geometry, first.material);
    }
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.name = parent.name;
    freezeLocalTransform(batch);
    for (const part of group) {
      // A source geometry can still be shared by an animated sibling.
      track.add(part.geometry);
      part.removeFromParent();
    }
    parent.add(batch);
  }
}

// Scene-space instances are safe here because the GLB parts are rigid and
// each lantern mount applies only translation and uniform scale.
export function instanceLanterns(scene, mounts, template, glass) {
  template.updateMatrixWorld(true);
  const mountMatrix = new Matrix4();
  template.traverse(part => {
    if (!part.isMesh) return;
    const material = part.material.emissive?.r > 0.2 ? glass : part.material.clone();
    const batch = new InstancedMesh(part.geometry.clone(), material, mounts.length);
    batch.name = "lanterns";
    batch.castShadow = batch.receiveShadow = true;
    mounts.forEach((mount, i) => {
      batch.setMatrixAt(i, mountMatrix.multiplyMatrices(mount.matrix, part.matrixWorld));
    });
    batch.computeBoundingSphere();
    freezeLocalTransform(batch);
    scene.add(batch);
  });
}
