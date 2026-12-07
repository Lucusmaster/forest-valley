import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";
import * as T from "three";
import { ground, nearPath, rng } from "./terrain.js";
import { onModelsReady } from "./model-kit.js";

const northernDeadwood = [
  [-30.5, 34.9, 0.37, 5.4, 0.48],
  [-34.4, 19.7, -0.70, 4.9, 0.42],
  [-40.8, 4.9, 0.96, 6.8, 0.46],
  [-23.8, -46.7, 0.83, 4.1, 0.36],
  [43.2, -32.7, -0.47, 3.9, 0.35],
  [25.3, -15.0, 1.21, 5.3, 0.39],
];

export function addWoodlandDetails(scene, bark, colliders, loadModels = onModelsReady, tracked, placements = northernDeadwood, mobile = false) {
  const random = rng(59021);
  const up = new T.Vector3(0, 1, 0);
  const bodyShape = new T.CylinderGeometry(0.72, 1, 1, 12, 3);
  const twigShape = new T.CylinderGeometry(0.3, 1, 1, 7);
  const exposedWood = new T.MeshStandardMaterial({
    color: "#9d7657",
    roughness: 0.85,
  });
  const ring = new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const rings = document.createElement("canvas");
  rings.width = rings.height = 128;
  const ctx = rings.getContext("2d");
  ctx.fillStyle = "#b5986e";
  ctx.fillRect(0, 0, 128, 128);
  for (let radius = 62; radius > 1; radius -= 3 + random() * 7) {
    ctx.beginPath();
    ctx.ellipse(63, 63, radius, radius * (0.85 + random() * 0.16), 0.32, 0, Math.PI * 2);
    ctx.strokeStyle = radius > 47 ? "#6d5139" : "#9a7552";
    ctx.lineWidth = 0.65 + random() * 2.3;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(63, 65);
  ctx.lineTo(87, 98);
  ctx.lineTo(101, 123);
  ctx.strokeStyle = "#523827";
  ctx.lineWidth = 2;
  ctx.stroke();
  const texture = new T.CanvasTexture(rings);
  texture.colorSpace = T.SRGBColorSpace;
  exposedWood.map = texture;
  const moss = new T.IcosahedronGeometry(1, 1);
  const mossMaterial = new T.MeshStandardMaterial({ color: "#596644", roughness: 0.96 });
  const mossColors = [0xb6a876, 0xbbbf8c, 0x8f9d6f, 0x95a183];
  const mossMatrices = [];
  const fungiMatrices = [];
  const placement = new T.Object3D();

  const logMeshes = [];
  const capMeshes = [];
  const twigs = [];
  function limb(a, b, thickness, geometry, isLog = false) {
    const direction = b.clone().sub(a);
    const mesh = new T.Mesh(geometry, bark);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.scale.set(thickness, direction.length(), thickness);
    mesh.quaternion.setFromUnitVectors(up, direction.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (isLog) logMeshes.push(mesh);
    else twigs.push(mesh);
    freezeLocalTransform(mesh);
    return direction;
  }

  for (const [x, z, angle, length, radius] of placements) {
    const a = new T.Vector3(
      x - Math.cos(angle) * length / 2,
      0,
      z - Math.sin(angle) * length / 2,
    );
    const b = new T.Vector3(2 * x - a.x, 0, 2 * z - a.z);
    if ([a, b].some((end) => nearPath(end.x, end.z) < 2.6)) continue;
    a.y = ground(a.x, a.z) + radius * 0.70;
    b.y = ground(b.x, b.z) + radius * 0.52;
    const direction = limb(a, b, radius, bodyShape, true);

    const cap = new T.Mesh(ring, exposedWood);
    cap.position.copy(a).addScaledVector(direction, -0.006);
    cap.quaternion.setFromUnitVectors(up, direction.clone().negate());
    cap.scale.set(radius * 0.97, 1, radius * 0.97);
    cap.receiveShadow = true;
    freezeLocalTransform(cap);
    scene.add(cap);
    capMeshes.push(cap);
    for (const along of [0, 0.25, 0.5, 0.75, 1]) {
      const p = a.clone().lerp(b, along);
      if (nearPath(p.x, p.z) > 2.25) colliders.push([p.x, p.z, radius + 0.22]);
    }

    for (const along of [0.31, 0.69]) {
      const start = a.clone().lerp(b, along);
      const tip = start.clone();
      tip.x += (random() - 0.5) * 0.89;
      tip.y += 0.26 + random() * 0.54;
      tip.z += along < 0.5 ? -0.45 : 0.55;
      limb(start, tip, radius * 0.32, twigShape);
    }

    for (let i = 0; i < 17; i++) {
      const thickness = radius * (0.21 + random() * 0.58);
      placement.position.copy(a).lerp(b, 0.10 + random() * 0.79);
      placement.position.y += radius * (0.65 + random() * 0.16);
      placement.position.z += (random() - 0.5) * radius;
      placement.scale.set(thickness * 1.42, thickness * 0.37, thickness);
      placement.rotation.set(0, random() * 2 * Math.PI, 0);
      placement.updateMatrix();
      mossMatrices.push(placement.matrix.clone());
    }

    // The overlapping brackets attach directly to the sides of damp deadwood.
    const outside = new T.Vector3(-direction.z, 0, direction.x).normalize();
    for (const [along, side] of [[.24, 1], [.66, -1]]) {
      const count = 2 + Math.floor(random() * 3);
      for (let i = 0; i < count; i++) {
        const t = along + (i - (count - 1) / 2) * .047;
        const localRadius = radius * (1 - .28 * t);
        const height = .26 + random() * .29;
        const size = radius * (.38 + random() * .40);
        placement.position.copy(a).lerp(b, t);
        placement.position.y += localRadius * height;
        placement.position.addScaledVector(outside, localRadius * side * .94 * Math.sqrt(1 - height * height));
        placement.rotation.set((random() - .50) * .18, Math.atan2(outside.x * side, outside.z * side), 0, "YXZ");
        placement.scale.set(size, size, size * (.72 + random() * .33));
        placement.updateMatrix();
        fungiMatrices.push(placement.matrix.clone());
      }
    }
  }

  if (tracked) mergeRigidParts(scene, twigs, tracked);
  const mossPatches = new T.InstancedMesh(moss, mossMaterial, mossMatrices.length);
  mossMatrices.forEach((matrix, i) => {
    mossPatches.setMatrixAt(i, matrix);
    mossPatches.setColorAt(i, new T.Color(mossColors[i % mossColors.length]));
  });
  mossPatches.receiveShadow = true;
  freezeLocalTransform(mossPatches);
  scene.add(mossPatches);
  let fungi = null;
  if (fungiMatrices.length) {
    fungi = new T.InstancedMesh(bracketGeometry(), new T.MeshLambertMaterial({
      vertexColors: true, side: T.DoubleSide,
    }), fungiMatrices.length);
    fungi.name = "woodlandBracketFungi";
    for (let i = 0; i < fungiMatrices.length; i++) fungi.setMatrixAt(i, fungiMatrices[i]);
    fungi.receiveShadow = true;
    freezeLocalTransform(fungi);
    scene.add(fungi);
  }
  loadModels(({ geo }) => {
    if (logMeshes.length) {
      const geometry = geo.fallenLog.clone();
      for (const mesh of logMeshes) mesh.geometry = geometry;
    }
    for (const cap of capMeshes) cap.visible = false;
    if (!mobile && fungi && fungi.parent) {
      fungi.geometry.dispose();
      fungi.geometry = geo.bracketFungi.clone();
      fungi.computeBoundingSphere();
    }
  });
  return texture;
}

function bracketGeometry() {
  const positions = [], colors = [], indices = [];
  const rings = ["#65523c", "#877055", "#b59268", "#9d7656", "#d0ae81", "#e2c195"].map((color) => new T.Color(color));
  const segments = 10;
  for (let ring = 0; ring < rings.length; ring++) {
    const radius = .08 + .92 * ring / (rings.length - 1);
    const tint = rings[ring];
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments - .5) * Math.PI * 1.14;
      const edge = radius * (1 + .067 * Math.sin(angle * 5 + 1.7));
      const tone = 1 + .09 * Math.cos(angle * 7);
      positions.push(Math.sin(angle) * edge * .62,
        Math.sin(radius * Math.PI * .80) * .10 - .085 * edge * edge,
        Math.cos(angle) * edge * .57 + .014);
      colors.push(tint.r * tone, tint.g * tone, tint.b * tone);
      if (ring && i) {
        const a = (ring - 1) * (segments + 1) + i - 1;
        const b = a + segments + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
