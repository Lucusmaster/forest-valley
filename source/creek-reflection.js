import { Box3, Frustum, Matrix4, PlaneGeometry, Vector3 } from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { riverStart, riverEnd, riverHalfWidth, riverX, waterLevel } from "./terrain.js";

// Reflector supplies the reflected camera and its oblique clip plane. The creek
// shader samples the result on the real water geometry instead of drawing a quad.
export function createCreekReflection(renderer, mobile) {
  if (mobile || !renderer.extensions.has("EXT_color_buffer_float")) return null;

  const geometry = new PlaneGeometry(1, 1);
  const reflector = new Reflector(geometry, {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
    clipBias: 0.0003,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = waterLevel;
  reflector.updateMatrixWorld();

  const target = reflector.getRenderTarget();
  const localFromWorld = reflector.matrixWorld.clone().invert();
  const projection = reflector.material.uniforms.textureMatrix.value;
  const matrix = new Matrix4();
  const ready = { value: 0 };
  const clipFromWorld = new Matrix4();
  const frustum = new Frustum();
  const reaches = [];
  for (let start = riverStart; start < riverEnd; start += 8) {
    const end = Math.min(riverEnd, start + 8);
    let west = Infinity;
    let east = -Infinity;
    for (let z = start; z <= end; z++) {
      const width = riverHalfWidth(z) + 0.70;
      const center = riverX(z);
      west = Math.min(west, center - width);
      east = Math.max(east, center + width);
    }
    reaches.push(new Box3(
      new Vector3(west, -0.08, start),
      new Vector3(east, 0.16, end),
    ));
  }
  let lastSampleAt = -Infinity;
  let cadence = 0.066;
  let reachLimit = 53;
  let enabled = true;
  let skipMeshes = [];
  let skipPrev = new Uint8Array(0);
  const lastCamPos = new Vector3(Infinity, Infinity, Infinity);
  const lastCamDir = new Vector3();
  const curCamDir = new Vector3();

  return {
    texture: target.texture,
    matrix,
    ready,
    setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) ready.value = 0;
      else lastSampleAt = -Infinity;
    },
    setCadence(sec, distance = 53) {
      cadence = Math.max(0.02, sec);
      reachLimit = distance;
    },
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
    resize(width, height) {
      const scale = Math.min(1, 720 / Math.max(width, height));
      target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      lastSampleAt = -Infinity;
      ready.value = 0;
    },
    update(scene, camera, water, time) {
      if (!enabled) {
        ready.value = 0;
        return;
      }
      camera.updateMatrixWorld();
      camera.getWorldDirection(curCamDir);
      const moved = lastCamPos.distanceToSquared(camera.position) > 0.0004 ||
        lastCamDir.distanceToSquared(curCamDir) > 0.00008;
      if (time - lastSampleAt < (moved ? cadence : cadence * 3.5)) return;
      lastSampleAt = time;
      lastCamPos.copy(camera.position);
      lastCamDir.copy(curCamDir);
      clipFromWorld.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(clipFromWorld);
      if (!reaches.some((reach) =>
        reach.distanceToPoint(camera.position) < reachLimit && frustum.intersectsBox(reach),
      )) {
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
        reflector.onBeforeRender(renderer, scene, camera);
        matrix.multiplyMatrices(projection, localFromWorld);
        ready.value = 1;
      } finally {
        for (let i = 0; i < skipCount; i++) {
          if (skipPrev[i]) skipMeshes[i].visible = true;
        }
        water.visible = true;
      }
    },
    dispose() {
      reflector.dispose();
      geometry.dispose();
    },
  };
}
