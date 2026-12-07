import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";
import { createMeadowDistanceCompactor } from "../meadow-distance-compactor.js";
import { InstancedFrustumCompactor } from "../perf-level3-instancing.js";
import { freezeWorldTransform } from "../static-meshes.js";

test("meadow compaction skips collapsed instances and keeps original order and colors", () => {
  const positions = [40, 2, -10.1, 10.4, 16, 1];
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), positions.length);
  const matrix = new Matrix4();
  for (const [i, x] of positions.entries()) {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, 0, 0));
    mesh.setColorAt(i, new Color((i + 1) / 8, 0, 0));
  }
  mesh.computeBoundingSphere();
  const sphere = mesh.boundingSphere.clone();
  const compact = createMeadowDistanceCompactor(mesh, 10);
  const visible = () => Array.from({ length: mesh.count }, (_, i) => [
    mesh.instanceMatrix.array[i * 16 + 12],
    mesh.instanceColor.array[i * 3],
  ]);
  compact(0, 0);
  assert.deepEqual(visible(), [1, 2, 3, 5].map(i => [Math.fround(positions[i]), (i + 1) / 8]));
  const version = mesh.instanceMatrix.version;
  compact(.7, 0);
  assert.equal(mesh.instanceMatrix.version, version);
  assert(visible().some(([x]) => x === Math.fround(10.4)));
  compact(23, 0);
  assert.deepEqual(visible(), [[16, 5 / 8]]);
  compact(100, 0);
  assert.equal(mesh.count, 0);
  compact(40, 0);
  assert.deepEqual(visible(), [[40, 1 / 8]]);
  compact(0, 0);
  assert.deepEqual(visible(), [1, 2, 3, 5].map(i => [Math.fround(positions[i]), (i + 1) / 8]));
  assert(mesh.boundingSphere.equals(sphere));
});

test("a mounted fixed mesh keeps its baked world transform through scene updates", () => {
  const parent = new Group(), child = new Group();
  parent.position.set(2, 5, 8);
  child.position.set(1, 3, 5);
  parent.add(child);
  freezeWorldTransform(child);
  parent.updateMatrixWorld(true);
  assert.equal(child.matrixAutoUpdate, false);
  assert.equal(child.matrixWorldAutoUpdate, false);
  assert.deepEqual(new Vector3().setFromMatrixPosition(child.matrixWorld).toArray(), [3, 8, 13]);
});


test("frustum compaction uploads only changed slots and keeps pending edits until rendering", () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
  const matrix = new Matrix4();
  const color = new Color();
  [0, 7, 2, 8].forEach((x, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, 0, -10));
    mesh.setColorAt(i, color.setRGB((i + 1) / 8, 0, 0));
  });
  const camera = new PerspectiveCamera(60, 1, .1, 100);
  const compactor = new InstancedFrustumCompactor(mesh, .01);
  const sample = x => {
    camera.position.x = x;
    camera.updateMatrixWorld(true);
    return compactor.update(camera);
  };

  assert.equal(sample(0), 2);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 16, count: 16 }]);
  assert.deepEqual(mesh.instanceColor.updateRanges, [{ start: 3, count: 3 }]);
  assert.equal(mesh.instanceMatrix.array[28], 2);
  assert.equal(mesh.instanceColor.array[3], 3 / 8);

  const version = mesh.instanceMatrix.version;
  assert.equal(sample(.5), 2);
  assert.equal(mesh.instanceMatrix.version, version);

  assert.equal(sample(3), 4);
  assert.equal(mesh.instanceMatrix.array[28], 7);
  assert.equal(mesh.instanceColor.array[3], 2 / 8);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 16, count: 16 }]);

  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceColor.clearUpdateRanges();
  const restoredVersion = mesh.instanceMatrix.version;
  assert.equal(sample(2), 3);
  assert.equal(mesh.instanceMatrix.version, restoredVersion, "shrinking only the count needs no upload");

  camera.aspect = 1.3;
  camera.updateProjectionMatrix();
  assert.equal(compactor.update(camera), 4);
});
