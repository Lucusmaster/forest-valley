/**
 * source/secret-realm-architecture.js (v5 Ultimate Art & Living Ecology Edition)
 * Adds:
 * - Hanging bioluminescent moss vines swaying gently from ancient archways
 * - Warm amber sconce lanterns creating cinematic warm-vs-cool contrast
 * - 24 swimming glowing Star Fish (InstancedMesh with GPU vertex tail wave)
 * - 12 low-lying drifting lake mist planes for ethereal depth
 */

import * as T from "three";
import { cloneModel } from "./scene-model-placement.js";

export function buildCrystalClusterGeometry() {
  const spires = [
    { x: 0.0, z: 0.0, h: 2.3, r: 0.34, rx: 0.04, rz: -0.03 },
    { x: 0.36, z: 0.18, h: 1.6, r: 0.24, rx: 0.22, rz: -0.24 },
    { x: -0.34, z: 0.24, h: 1.4, r: 0.22, rx: 0.26, rz: 0.28 },
    { x: 0.16, z: -0.34, h: 1.15, r: 0.19, rx: -0.28, rz: -0.18 },
    { x: -0.24, z: -0.28, h: 0.95, r: 0.17, rx: -0.22, rz: 0.24 },
  ];
  const positions = [];
  const normals = [];
  const tmp = new T.Vector3();
  const nTmp = new T.Vector3();
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();

  for (const s of spires) {
    const cone = new T.ConeGeometry(s.r, s.h, 6, 1);
    cone.translate(0, s.h * 0.5, 0);
    const nonIdx = cone.toNonIndexed();
    e.set(s.rx, 0, s.rz);
    q.setFromEuler(e);
    m.compose(new T.Vector3(s.x, 0, s.z), q, new T.Vector3(1, 1, 1));
    const nMat = new T.Matrix3().getNormalMatrix(m);
    const pos = nonIdx.attributes.position;
    const norm = nonIdx.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(m);
      nTmp.fromBufferAttribute(norm, i).applyMatrix3(nMat).normalize();
      positions.push(tmp.x, tmp.y, tmp.z);
      normals.push(nTmp.x, nTmp.y, nTmp.z);
    }
    cone.dispose();
    nonIdx.dispose();
  }

  const merged = new T.BufferGeometry();
  merged.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  return merged;
}

export function buildAncientArchway({ stoneMat, bronzeMat, glowMat, amberMat, vineMat, span = 7.4, height = 8.2 } = {}) {
  const group = new T.Group();
  const halfSpan = span * 0.5;

  for (const sign of [-1, 1]) {
    const base = new T.Mesh(new T.BoxGeometry(1.7, 1.2, 1.7), stoneMat);
    base.position.set(sign * halfSpan, 0.6, 0);
    const shaft = new T.Mesh(new T.CylinderGeometry(0.58, 0.72, height - 2.0, 8), stoneMat);
    shaft.position.set(sign * halfSpan, 1.2 + (height - 2.0) * 0.5, 0);
    const capital = new T.Mesh(new T.BoxGeometry(1.6, 0.75, 1.6), stoneMat);
    capital.position.set(sign * halfSpan, height - 0.6, 0);
    const band = new T.Mesh(new T.TorusGeometry(0.68, 0.08, 8, 16), bronzeMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(sign * halfSpan, height - 1.15, 0);

    // Warm Amber Sconce Lantern for cinematic warm/cool contrast
    const sconce = new T.Mesh(new T.OctahedronGeometry(0.28, 0), amberMat ?? glowMat);
    sconce.position.set(sign * (halfSpan - 0.8), height * 0.52, 0.6);
    group.add(base, shaft, capital, band, sconce);
  }

  const arch = new T.Mesh(new T.TorusGeometry(halfSpan, 0.55, 8, 24, Math.PI), stoneMat);
  arch.position.y = height - 0.5;
  const lintel = new T.Mesh(new T.BoxGeometry(span + 2.2, 0.72, 1.5), stoneMat);
  lintel.position.y = height + 0.15;
  const keystone = new T.Mesh(new T.OctahedronGeometry(0.45, 0), glowMat);
  keystone.position.set(0, height + halfSpan * 0.42, 0.45);
  group.add(arch, lintel, keystone);

  // Hanging bioluminescent moss vines draping off the lintel
  if (vineMat) {
    for (let i = -3; i <= 3; i++) {
      const len = 1.6 + ((Math.abs(i) * 7) % 3) * 0.85;
      const vine = new T.Mesh(new T.PlaneGeometry(0.24, len, 1, 4), vineMat);
      vine.position.set(i * 1.15, height - len * 0.5 - 0.1, (i % 2 ? 0.55 : -0.55));
      group.add(vine);
    }
  }
  return group;
}

export function buildRuneCauseway({ stoneMat, runeMat, length = 16, width = 3.8 } = {}) {
  const group = new T.Group();
  const slab = new T.Mesh(new T.BoxGeometry(width, 0.6, length), stoneMat);
  slab.position.y = -0.3;
  const lowerPlinth = new T.Mesh(new T.BoxGeometry(width + 0.7, 0.8, length + 0.5), stoneMat);
  lowerPlinth.position.y = -0.9;
  group.add(slab, lowerPlinth);

  for (const side of [-1, 1]) {
    const strip = new T.Mesh(new T.BoxGeometry(0.12, 0.06, length - 0.6), runeMat);
    strip.position.set(side * (width * 0.44), 0.02, 0);
    group.add(strip);
  }
  return group;
}

export function buildHeroCentralTower({ stoneMat, bronzeMat, glowCyanMat, glowGoldMat }) {
  const group = new T.Group();
  const plinth1 = new T.Mesh(new T.CylinderGeometry(6.4, 7.6, 2.2, 12), stoneMat);
  plinth1.position.y = -2.9;
  const plinth2 = new T.Mesh(new T.CylinderGeometry(5.5, 6.2, 2.0, 12), stoneMat);
  plinth2.position.y = -0.8;
  group.add(plinth1, plinth2);

  const shaft = new T.Mesh(new T.CylinderGeometry(3.8, 4.9, 14.5, 16), stoneMat);
  shaft.position.y = 7.4;
  group.add(shaft);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = new T.Mesh(new T.BoxGeometry(0.7, 13.5, 1.3), stoneMat);
    rib.position.set(Math.cos(a) * 4.35, 6.8, Math.sin(a) * 4.35);
    rib.rotation.y = -a + Math.PI / 2;
    group.add(rib);
  }

  const crownDeck = new T.Mesh(new T.CylinderGeometry(4.6, 3.6, 1.4, 12), stoneMat);
  crownDeck.position.y = 15.2;
  const crownRing = new T.Mesh(new T.TorusGeometry(4.65, 0.22, 10, 36), bronzeMat);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.y = 15.8;
  group.add(crownDeck, crownRing);

  const armillaryGroup = new T.Group();
  armillaryGroup.position.y = 18.8;
  const arm1 = new T.Mesh(new T.TorusGeometry(1.75, 0.09, 8, 32), bronzeMat);
  arm1.rotation.set(0.65, 0.2, 0);
  const arm2 = new T.Mesh(new T.TorusGeometry(2.05, 0.08, 8, 32), bronzeMat);
  arm2.rotation.set(-0.6, 0.85, 0.4);
  const starCore = new T.Mesh(new T.OctahedronGeometry(1.05, 1), glowGoldMat);
  armillaryGroup.add(arm1, arm2, starCore);
  group.add(armillaryGroup);

  const sealRings = [0, 1, 2].map((idx) => {
    const ring = new T.Mesh(new T.TorusGeometry(5.35 + idx * 0.65, 0.20, 12, 40), glowCyanMat.clone());
    ring.position.y = 4.2 + idx * 3.4;
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    return ring;
  });

  return { group, collider: shaft, sealRings, armillaryGroup, starCore };
}

export function buildPerimeterCascades(waterCurtainMat, mistMat) {
  const group = new T.Group();
  const placements = [
    { x: 46, z: 34, rotY: -2.4, w: 9, h: 32 },
    { x: -46, z: 34, rotY: 2.4, w: 9, h: 32 },
    { x: 48, z: -32, rotY: -0.9, w: 10, h: 34 },
    { x: -48, z: -32, rotY: 0.9, w: 10, h: 34 },
  ];
  for (const p of placements) {
    const fall = new T.Mesh(new T.PlaneGeometry(p.w, p.h, 12, 16), waterCurtainMat);
    fall.position.set(p.x, p.h * 0.5 - 4.0, p.z);
    fall.rotation.y = p.rotY;
    const mist = new T.Mesh(new T.CylinderGeometry(p.w * 0.75, p.w * 1.15, 5.5, 16, 1, true), mistMat);
    mist.position.set(p.x, -1.5, p.z);
    group.add(fall, mist);
  }
  return group;
}

/** 24 Swimming Luminous Star Fish circling gracefully beneath the mirror lake */
export function createStarFishSchool(count = 24) {
  const geo = new T.ConeGeometry(0.14, 0.72, 6);
  geo.rotateX(Math.PI / 2);
  const mat = new T.MeshStandardMaterial({
    color: 0x7ef2ff,
    emissive: new T.Color(0x38d9f5),
    emissiveIntensity: 1.45,
    roughness: 0.18,
    transparent: true,
    opacity: 0.88,
  });
  const inst = new T.InstancedMesh(geo, mat, count);
  const fishData = Array.from({ length: count }, (_, i) => ({
    radius: 8.5 + (i % 5) * 3.4,
    speed: (0.18 + (i % 4) * 0.055) * (i % 2 === 0 ? 1 : -1),
    phase: (i / count) * Math.PI * 2,
    depthOffset: 0.45 + (i % 3) * 0.25,
  }));
  const dummy = new T.Object3D();

  return {
    mesh: inst,
    update(clock, waterY) {
      for (let i = 0; i < count; i++) {
        const f = fishData[i];
        const a = f.phase + clock * f.speed;
        const x = Math.cos(a) * f.radius;
        const z = Math.sin(a) * f.radius;
        const y = Math.max(-3.6, waterY - f.depthOffset + Math.sin(clock * 2.2 + f.phase) * 0.12);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, -a + (f.speed > 0 ? 0 : Math.PI) + Math.sin(clock * 7 + f.phase) * 0.12, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    },
  };
}

/** 12 Low-Lying Drifting Lake Mist Layers */
export function createDriftingLakeMist(count = 12) {
  const group = new T.Group();
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float soft = smoothstep(1.0, 0.1, d);
        float wisp = 0.65 + 0.35 * sin(vUv.x * 8.0 + uTime * 0.7) * cos(vUv.y * 8.0 - uTime * 0.5);
        gl_FragColor = vec4(vec3(0.28, 0.72, 0.88), soft * wisp * 0.16);
      }
    `,
  });

  const layers = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rad = 12 + (i % 3) * 11;
    const plane = new T.Mesh(new T.PlaneGeometry(16, 16), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(Math.cos(a) * rad, 0.6 + (i % 3) * 0.55, Math.sin(a) * rad);
    group.add(plane);
    layers.push(plane);
  }

  return {
    group,
    update(clock, waterY) {
      mat.uniforms.uTime.value = clock;
      group.position.y = waterY;
      layers.forEach((p, i) => {
        p.rotation.z = clock * (0.04 + (i % 3) * 0.015) * (i % 2 ? 1 : -1);
      });
    },
  };
}

/** V6: Upper Cavern Ruined Stone Viaducts & Broken Balconies (rich verticality when looking up!) */
export function buildUpperRuinedViaducts(stoneMat, bronzeMat) {
  const group = new T.Group();
  const spans = [
    { x: 34, y: 11.5, z: 22, rotY: -0.55, len: 18 },
    { x: -34, y: 12.2, z: 20, rotY: 0.55, len: 18 },
    { x: 32, y: 13.0, z: -24, rotY: 0.65, len: 16 },
    { x: -32, y: 12.6, z: -24, rotY: -0.65, len: 16 },
  ];
  for (const s of spans) {
    const seg = new T.Group();
    seg.position.set(s.x, s.y, s.z);
    seg.rotation.y = s.rotY;
    const deck = new T.Mesh(new T.BoxGeometry(s.len, 0.85, 3.4), stoneMat);
    const railL = new T.Mesh(new T.BoxGeometry(s.len * 0.85, 0.55, 0.28), stoneMat);
    railL.position.set(0, 0.65, 1.5);
    const railR = new T.Mesh(new T.BoxGeometry(s.len * 0.72, 0.55, 0.28), stoneMat);
    railR.position.set(0.6, 0.65, -1.5);
    // Supporting colonnade arches underneath
    for (const ox of [-s.len * 0.3, s.len * 0.3]) {
      const col = new T.Mesh(new T.CylinderGeometry(0.55, 0.75, 16, 8), stoneMat);
      col.position.set(ox, -8.2, 0);
      const collar = new T.Mesh(new T.TorusGeometry(0.68, 0.09, 8, 16), bronzeMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(ox, -0.75, 0);
      seg.add(col, collar);
    }
    seg.add(deck, railL, railR);
    group.add(seg);
  }
  return group;
}

/** V6: Interactive 3-Ring Celestial Astrolabe inside the hidden Star Chamber */
export function buildCelestialAstrolabe(bronzeMat, glowGoldMat, glowCyanMat) {
  const group = new T.Group();
  const base = new T.Mesh(new T.CylinderGeometry(2.4, 2.9, 0.6, 16), bronzeMat);
  base.position.y = 0.3;
  group.add(base);

  const ringMeshes = [], pointers = [];
  const rings = [0, 1, 2].map((i) => {
    const r = 1.15 + i * 0.45;
    const ring = new T.Group();
    const mesh = new T.Mesh(new T.TorusGeometry(r, 0.08, 10, 36), i === 1 ? glowGoldMat : bronzeMat);
    ringMeshes.push(mesh);
    ring.add(mesh);
    ring.position.y = 2.4;
    // Pointer gem on each ring to visualize alignment
    const gem = new T.Mesh(new T.OctahedronGeometry(0.16, 0), glowCyanMat);
    gem.position.set(r, 0, 0);
    pointers.push(gem);
    ring.add(gem);
    group.add(ring);
    return ring;
  });

  const heart = new T.Group();
  const heartMesh = new T.Mesh(new T.OctahedronGeometry(0.42, 1), glowGoldMat);
  heart.add(heartMesh);
  heart.position.y = 2.4;
  group.add(heart);

  return {
    group, rings, heart,
    setModel(source) {
      if (!source) return;
      const model = cloneModel(source);
      const authoredRings = rings.map((_, i) => model.getObjectByName(`AstrolabeRing_${i}`));
      const authoredHeart = model.getObjectByName("AstrolabeHeart");
      if (!authoredHeart || authoredRings.some(ring => !ring)) return;
      authoredRings.forEach((mesh, i) => {
        mesh.position.y -= rings[i].position.y;
        mesh.rotateX(Math.PI / 2);
        rings[i].add(mesh);
        ringMeshes[i].visible = false;
        pointers[i].position.x = [1.15, 1.62, 2.10][i];
      });
      authoredHeart.position.y -= heart.position.y;
      heart.add(authoredHeart);
      heartMesh.visible = base.visible = false;
      group.add(model);
    },
  };
}

/** V6: Spiraling Updraft Wind Vortex Pillar (lifts player smoothly to upper cavern ledges!) */
export function createUpdraftVortex(pos, height = 11.5, radius = 2.2) {
  const group = new T.Group();
  group.position.copy(pos);

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { uTime: { value: 0 }, uActive: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uActive;
      void main() {
        float spiral = sin((vUv.x * 6.0 + vUv.y * 10.0 - uTime * 5.2) * 3.14159) * 0.5 + 0.5;
        float ribbon = smoothstep(0.68, 0.96, spiral);
        float fade = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        gl_FragColor = vec4(vec3(0.45, 1.45, 1.85), ribbon * fade * 0.65 * uActive);
      }
    `,
  });

  const cyl = new T.Mesh(new T.CylinderGeometry(radius * 0.85, radius * 1.1, height, 20, 1, true), mat);
  cyl.position.y = height * 0.5;
  group.add(cyl);

  return {
    group,
    pos,
    height,
    radius,
    setActive(on) {
      group.visible = on;
      mat.uniforms.uActive.value = on ? 1 : 0;
    },
    update(clock) {
      mat.uniforms.uTime.value = clock;
      cyl.rotation.y = clock * 1.4;
    },
  };
}

/** V6: Diegetic Floating Diamond Marker above interactive puzzle objects */
export function createInteractionMarker(color = 0xffd573) {
  const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.88 });
  const mesh = new T.Mesh(new T.OctahedronGeometry(0.22, 0), mat);
  mesh.scale.set(0.75, 1.35, 0.75);
  return mesh;
}
