import { rng, trailMoments } from "./terrain.js";

import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

export function addTrailMoments(T, scene, { ground, tracked }) {
  const dew = createDewFern(T, scene, ground);
  const chime = createBambooChime(T, scene, ground, tracked);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const moments = { dew, chime };
  return {
    trigger(id) {
      if (id === "dew" || id === "chime") moments[id].trigger();
    },
    update(t, dt) {
      dew.update(t, dt, reducedMotion.matches);
      chime.update(t, dt, reducedMotion.matches);
    },
  };
}

function createDewFern(T, scene, ground) {
  const { x, z } = trailMoments.dew;
  const fern = new T.Group();
  fern.position.set(x, ground(x, z) - 0.018, z);
  scene.add(fern);
  const random = rng(9013);
  const position = [], color = [];
  const shaded = new T.Color("#303f36");
  const light = new T.Color("#adb078");
  const vein = new T.Color("#a68f62");
  const arch = (u) => 0.73 * Math.sin(u * 2.21) + u * 0.11;
  const triangle = (a, b, c, first, second, third) => {
    position.push(...a, ...b, ...c);
    color.push(first.r, first.g, first.b, second.r, second.g, second.b, third.r, third.g, third.b);
  };
  for (let i = 0; i < 15; i++) {
    const u = i / 15;
    const next = (i + 1) / 15;
    const rootX = u * 0.95;
    const rise = arch(u), nextRise = arch(next);
    const w = 0.007 * (1 - u * 0.85);
    const a = [rootX, rise, w];
    const b = [rootX, rise, -w];
    const c = [next * 0.95, nextRise, w * 0.8];
    const d = [next * 0.95, nextRise, -w * 0.8];
    triangle(a, b, c, vein, shaded, light);
    triangle(b, d, c, shaded, vein, light);
    if (i < 3) continue;
    const length = (0.21 + 0.036 * random()) * Math.sin(u * 2.94);
    for (const side of [-1, 1]) {
      const upper = [rootX + 0.06, rise + 0.016, side * length * 0.25];
      const rib = [rootX + 0.088, rise + 0.039, side * length * 0.53];
      const lower = [rootX + 0.113, rise - 0.009, side * length * 0.38];
      const tip = [rootX + 0.14 + length * 0.21, rise + 0.009, side * length];
      triangle(a, upper, rib, shaded, shaded, light);
      triangle(a, rib, lower, shaded, light, light);
      triangle(upper, tip, rib, shaded, vein, light);
      triangle(rib, tip, lower, light, vein, shaded);
    }
  }
  const frondShape = new T.BufferGeometry();
  frondShape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  frondShape.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  frondShape.computeVertexNormals();
  const leaves = new T.InstancedMesh(frondShape, new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    emissive: "#405349",
    emissiveIntensity: 0.22,
  }), 10);
  leaves.receiveShadow = true;
  fern.add(leaves);
  const drops = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshStandardMaterial({
    color: "#a8bfc1",
    emissive: "#5b7b87",
    emissiveIntensity: 0.41,
    roughness: 0.095,
    metalness: 0.21,
  }), leaves.count * 2);
  fern.add(drops);
  leaves.frustumCulled = drops.frustumCulled = false;
  leaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const dummy = new T.Object3D();
  const bead = new T.Vector3();
  const drop = new T.Object3D();
  const fronds = Array.from({ length: leaves.count }, (_, i) => {
    const leafAt = (8 + Math.floor(random() * 5)) / 15;
    const side = i % 2 ? -1 : 1;
    return {
      angle: (i / leaves.count) * Math.PI * 2 + random() * 0.48,
      spread: 0.56 + random() * 0.39,
      height: 0.69 + random() * 0.34,
      size: (i % 4 ? 0.009 + random() * 0.009 : 0.002),
      attachment: new T.Vector3(leafAt * 0.95 + 0.088, arch(leafAt) + 0.06,
        side * 0.12 * Math.sin(leafAt * 2.82)),
      launch: new T.Vector3(),
    };
  });
  let age = Infinity;
  let idleAccum = Infinity;
  return {
    trigger() {
      age = 0;
      idleAccum = Infinity;
    },
    update(t, dt, reduced) {
      const capture = age === 0;
      age += dt;
      if (!capture && age >= 1.4) {
        idleAccum += dt;
        if (idleAccum < 1 / 24 && dt > 0) return;
        idleAccum = 0;
      }
      fronds.forEach((frond, index) => {
        const pulse = reduced || age >= 1.4
          ? 0
          : Math.sin(age * 16 + index * 0.6) * Math.exp(-age * 3.9);
        const flutter = reduced ? 0 : 0.016 * Math.sin(t * 1.55 + index);
        dummy.rotation.set(0, frond.angle, -0.17 + flutter + pulse * 0.19, "YXZ");
        dummy.scale.set(frond.spread, frond.height, frond.spread);
        dummy.updateMatrix();
        leaves.setMatrixAt(index, dummy.matrix);
        bead.copy(frond.attachment).applyMatrix4(dummy.matrix);
        if (capture) frond.launch.copy(bead);

        drop.position.copy(bead);
        drop.scale.setScalar(frond.size * Math.min(1, Math.max(0, (age - 1.2) * 0.66)));
        drop.updateMatrix();
        drops.setMatrixAt(index, drop.matrix);

        drop.position.copy(frond.launch);
        if (age < 0.66) {
          const velocity = reduced ? 0.21 : 0.53;
          drop.position.x += Math.cos(frond.angle) * age * velocity;
          drop.position.z -= Math.sin(frond.angle) * age * velocity;
          drop.position.y += age * 0.19 - 2.65 * age * age;
        }
        const falling = age < 0.66 && drop.position.y > 0;
        drop.scale.setScalar(falling ? frond.size * 1.38 * (1 - age * 1.48) : 0);
        drop.updateMatrix();
        drops.setMatrixAt(index + leaves.count, drop.matrix);
      });
      leaves.instanceMatrix.needsUpdate = true;
      drops.instanceMatrix.needsUpdate = true;
    },
  };
}

function createBambooChime(T, scene, ground, tracked) {
  const { x, z } = trailMoments.chime;
  const chime = new T.Group();
  chime.position.set(x, ground(x, z), z);
  chime.rotation.y = -0.49;
  scene.add(chime);

  const oak = new T.MeshStandardMaterial({ color: "#7b5e4d", roughness: 0.91 });
  const endGrain = new T.MeshStandardMaterial({ color: "#9b7c5b", roughness: 0.88 });
  const binding = new T.MeshStandardMaterial({ color: "#9d8a6b", roughness: 0.96 });
  const hemp = new T.MeshStandardMaterial({ color: "#574d40", roughness: 0.94 });
  const copper = new T.MeshStandardMaterial({ color: "#837059", roughness: 0.59, metalness: 0.34 });
  const reedFinish = ["#ad9062", "#9e7c58", "#967f50", "#8a8061", "#bea176"].map((color) =>
    new T.MeshStandardMaterial({ color, roughness: 0.64, side: T.DoubleSide }),
  );
  for (const [material, period] of [[oak, 26], ...reedFinish.map((material) => [material, 43])]) {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 timberSample;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n timberSample=position;");
      shader.fragmentShader = "varying vec3 timberSample;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\n"
        + "float xGrain = atan(timberSample.x, timberSample.z);\n"
        + "float grains = sin(xGrain*" + period.toFixed(1) + "+sin(timberSample.y*8.2)*.95);\n"
        + "diffuseColor.rgb *= .91 + .09*grains + .08*sin(xGrain*11.0+timberSample.y*4.0);");
    };
    material.customProgramCacheKey = () => "xinyu-chime-" + period;
  }

  const taperedPole = new T.CylinderGeometry(0.83, 1, 1, 11);
  const collar = new T.CylinderGeometry(1, 1, 1, 13, 1, true);
  const fiberLoop = new T.TorusGeometry(1, 0.075, 4, 16).rotateX(Math.PI / 2);
  const disk = new T.CylinderGeometry(1, 1, 1, 15);
  const peg = new T.SphereGeometry(1, 8, 5);
  const up = new T.Vector3(0, 1, 0);
  const offset = new T.Vector3();

  function part(parent, geometry, material, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function piece(parent, material, from, to, radius) {
    offset.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const wood = part(parent, taperedPole, material, from[0] + offset.x * 0.5,
      from[1] + offset.y * 0.5, from[2] + offset.z * 0.5, radius, offset.length(), radius);
    wood.quaternion.setFromUnitVectors(up, offset.normalize());
    return wood;
  }

  piece(chime, oak, [0.32, -0.15, 0.05], [0.37, 0.78, 0.035], 0.067).castShadow = true;
  piece(chime, oak, [0.37, 0.78, 0.035], [0.42, 1.74, -0.01], 0.055).castShadow = true;
  piece(chime, oak, [0.50, 1.71, -0.025], [0.17, 1.71, 0], 0.036);
  piece(chime, oak, [0.17, 1.71, 0], [-0.21, 1.76, 0.025], 0.031).castShadow = true;
  piece(chime, oak, [0.40, 1.47, 0.007], [0.24, 1.72, 0.006], 0.024);
  part(chime, peg, endGrain, -0.21, 1.76, 0.025, 0.014, 0.021, 0.020);
  for (let i = 0; i < 4; i++) {
    const wrap = part(chime, fiberLoop, binding, 0.423, 1.665 + 0.016 * i, -0.01, 0.055, 0.050, 0.057);
    wrap.rotation.z = 0.11 + i * 0.014;
  }
  const lid = part(chime, disk, endGrain, -0.032, 1.573, 0.016, 0.128, 0.038, 0.128);
  const lidRing = part(chime, fiberLoop, binding, -0.032, 1.579, 0.016, 0.125, 0.086, 0.125);
  const hook = part(chime, fiberLoop, copper, -0.032, 1.682, 0.016, 0.028, 0.033, 0.028);
  hook.rotation.z = Math.PI / 2;
  piece(chime, hemp, [-0.032, 1.688, 0.016], [-0.032, 1.571, 0.016], 0.005);
  const rods = [0.43, 0.30, 0.49, 0.36, 0.39].map((length, index) => {
    const angle = index * (Math.PI * 2 / 5) + 0.42;
    const pivot = new T.Group();
    pivot.position.set(-0.032 + Math.cos(angle) * 0.106, 1.559, 0.016 + Math.sin(angle) * 0.106);
    chime.add(pivot);
    const lead = 0.104 + (index % 2) * 0.025;
    const radius = 0.022 + (index % 3) * 0.004;
    part(pivot, taperedPole, hemp, 0, -lead * 0.56, 0, 0.0031, lead * 1.16, 0.0031);
    part(pivot, collar, reedFinish[index], 0, -lead - length * 0.49, 0, radius, length, radius);
    const tint = index % 2 === 0 ? endGrain : binding;
    for (const at of [-lead, -lead - length * 0.69, -lead - length * 0.985]) {
      part(pivot, fiberLoop, tint, 0, at, 0, radius * 0.96, radius * 0.90, radius * 0.96);
    }
    const notch = part(pivot, peg, endGrain, -radius * 0.67, -lead - 0.034,
      radius * 0.70, 0.005, 0.008, 0.004);
    notch.rotation.y = angle;
    return pivot;
  });

  const striker = new T.Group();
  striker.position.set(-0.032, 1.559, 0.016);
  chime.add(striker);
  part(striker, taperedPole, hemp, 0, -0.32, 0, 0.0035, 0.64, 0.0035);
  part(striker, disk, endGrain, 0, -0.37, 0, 0.048, 0.023, 0.048);
  const shape = new T.Shape();
  shape.moveTo(-0.024, 0.084);
  shape.quadraticCurveTo(0.039, 0.062, 0.049, -0.006);
  shape.quadraticCurveTo(0.037, -0.062, -0.016, -0.083);
  shape.quadraticCurveTo(-0.058, -0.045, -0.042, 0.027);
  shape.closePath();
  const sailGeometry = new T.ExtrudeGeometry(shape, { depth: 0.009, bevelEnabled: false, curveSegments: 5 });
  const sail = part(striker, sailGeometry, copper, 0, -0.695, 0, 1, 1, 1);
  sail.rotation.set(0.13, 0.65, -0.19);

  chime.name = "bamboo chime frame";
  freezeLocalTransform(chime);
  mergeRigidParts(chime, chime.children.filter(child => child.isMesh), tracked);
  for (const pivot of rods) {
    pivot.name = "bamboo chime tube";
    mergeRigidParts(pivot, pivot.children.slice(), tracked);
  }
  striker.name = "bamboo chime striker";
  mergeRigidParts(striker, striker.children.slice(), tracked);
  let age = 3;
  return {
    trigger() {
      age = 0;
    },
    update(t, dt, reduced) {
      age = Math.min(age + dt, 3);
      const hit = Math.exp(-age * 1.8) * (1 - age / 3) * (reduced ? 0.14 : 0.32);
      const wind = reduced ? 0 : 0.062;
      rods.forEach((rod, index) => {
        rod.rotation.z = wind * Math.sin(t * 1.39 + index * 1.57)
          + hit * Math.sin(age * (7.2 + index * 0.84) + index * 0.68);
        rod.rotation.x = wind * 0.6 * Math.sin(t * 0.94 + index)
          + hit * 0.56 * Math.sin(age * 8.4 + index);
      });
      striker.rotation.z = wind * 1.42 * Math.sin(t * 1.04) + hit * Math.sin(age * 7.5);
      lid.rotation.z = wind * Math.sin(t * 0.68) * 0.26;
      lidRing.rotation.z = lid.rotation.z;
    },
  };
}
