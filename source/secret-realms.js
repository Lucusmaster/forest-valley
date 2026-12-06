import * as T from "three";
import { canopyPavilion, canopyRoute, canopyWidth, creekStones, echoCave, ground, rng } from "./terrain.js";
import { matte, part, rounded, stroke, turned } from "./sculpt-kit.js";
import { addHandpanModel } from "./handpan-model.js";
import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

export { secretRealms } from "./terrain.js";

export const waterfallVeil = [echoCave.endX - .24, echoCave.y, echoCave.z];

export function addSecretRealms(scene, surfaces, save, tracked, reducedMotion, colliders) {
  const solid = new T.Group();
  solid.name = "Secret realm structures";
  scene.add(solid);
  const { rockMaterial: slate, woodMaterial: wood, barkMaterial: bark } = surfaces;
  const box = new T.BoxGeometry(1, 1, 1), sphere = rounded();
  const random = rng(90331);
  const rope = matte(0x675443), cedar = matte(0x593828), tile = matte(0x376064);
  const crystal = matte(0x9fdbcf, { emissive: 0x73d6cd, emissiveIntensity: .65, roughness: .28 });
  const glass = matte(0xffcf79, { emissive: 0xffaa49, emissiveIntensity: .98 });
  const beam = (mat, x, y, z, sx, sy, sz) => part(solid, box, mat, x, y, z, sx, sy, sz);

  const steppingProfile = [[0,-.52],[.60,-.49],[.87,-.39],[1,-.19],[1,-.06],[.92,-.029],[.68,-.01],[.30,-.002],[0,0]];
  const stepping = turned(steppingProfile);
  for (const {x, y, z, width, radius} of creekStones) {
    part(solid, stepping, slate, x, y, z, width, 1, radius);
  }
  const piano = creekStones.at(-1);
  // Inlaid arcs mark the low, flat seating area without impeding movement.
  const groove = matte(0x41656a);
  for (const r of [.28, .43, .61]) {
    const arc = new T.TorusGeometry(r, .009, 6, 28, Math.PI * 1.24);
    part(solid, arc, groove, piano.x + .7, piano.y + .009, piano.z).rotation.set(-Math.PI / 2, 0, .4);
  }

  const cave = echoCave;
  const veil = new T.Mesh(new T.PlaneGeometry(2.7, 2.4), new T.MeshBasicMaterial({
    color: 0x79d9ec, transparent: true, opacity: .32, depthWrite: false, side: T.DoubleSide,
  }));
  veil.position.set(waterfallVeil[0], waterfallVeil[1] + 1.2, waterfallVeil[2]);
  veil.rotation.y = Math.PI / 2;
  scene.add(veil);
  for (let i = 0; i < 5; i++) {
    const x = cave.startX + 1.34 + i * .66;
    colliders.push([x,cave.z-2.07,.61],[x,cave.z+2.07,.61]);
  }
  for (let i = -2; i <= 2; i++) colliders.push([cave.endX+.39,cave.z+i*.79,.65]);
  // Natural stepped rock floor embedded into the shore instead of an exposed dark rectangular box.
  for (let i = 0; i < 6; i++) {
    const pz = cave.north + .35 + i * ((cave.south - cave.north - .7) / 5);
    part(solid, stepping, slate, cave.pathX, cave.y + .01, pz, 1.05, .95, .92);
  }
  for (let ix = 0; ix < 4; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      part(solid, stepping, slate, cave.startX + .55 + ix * 1.15, cave.y + .01, cave.z + iz * 1.02, 1.12, .95, .98);
    }
  }

  // Sculpted angular cliff vault & waterfall ledges so all three waterfalls pour visibly from solid mossy rock.
  const cragRock = new T.DodecahedronGeometry(1, 1);
  {
    const pos = cragRock.attributes.position;
    const cols = [];
    const base = new T.Color("#9aa7a9"), moss = new T.Color("#73877b"), tone = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const n = 1 + .16 * Math.sin(vx * 5.2 + vy * 3.7) * Math.cos(vz * 4.8 - vy * 2.1);
      pos.setXYZ(i, vx * n, vy * (.78 + .18 * Math.sign(vy)), vz * n);
      tone.copy(base).lerp(moss, Math.max(0, vy) * .36).multiplyScalar(.88 + .16 * Math.sin(vx * 3 + vz * 4));
      cols.push(tone.r, tone.g, tone.b);
    }
    cragRock.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    cragRock.computeVertexNormals();
  }
  for (let rib = 0; rib < 8; rib++) {
    const x = cave.startX + .62 + rib * .52;
    for (let i = 0; i <= 10; i++) {
      const a = i / 10 * Math.PI;
      const stone = part(solid, cragRock, slate, x, cave.y + .22 + Math.sin(a) * 2.95,
        cave.z + Math.cos(a) * 2.48, .54 + random() * .22, .42 + random() * .14, .52 + random() * .16);
      stone.rotation.set(a * .6, (random() - .5) * .5, (random() - .5) * .3);
    }
  }
  // Overhanging cliff ledges strictly ABOVE the cave ceiling (y >= 4.2) and flanking rocks behind the bank path (dx >= 2.9).
  for (const [dx, y, dz, sx, sy, sz, rotY] of [
    [2.55, 4.95, -2.15, 1.85, 1.15, 1.75, .35],
    [3.35, 2.75, -3.25, 1.75, 2.45, 1.45, -.25],
    [2.35, 4.45, 0.0, 2.05, .95, 2.35, -.18],
    [3.25, 5.15, 0.05, 2.25, 1.35, 2.65, .28],
    [2.55, 5.65, 2.3, 1.9, 1.25, 1.8, -.32],
    [3.35, 2.85, 3.35, 1.75, 2.65, 1.55, .24],
  ]) {
    const slab = part(solid, cragRock, slate, cave.startX + dx, y, cave.z + dz, sx, sy, sz);
    slab.rotation.set(.1, rotY, -.14);
  }
  for (let row = 0; row < 4; row++) {
    for (let i = -2; i <= 2; i++) part(solid, cragRock, slate, cave.endX + 1.05, cave.y + .48 + row * 1.05,
      cave.z + i * .95, .64 + random() * .22, .68, .72);
  }
  cragRock.dispose();
  const quartz = turned([[0,0],[.85,0],[1,.18],[.88,.77],[0,1]], 6);
  for (const [x, z] of [[cave.x-.55,cave.z-1.52],[cave.x+.82,cave.z+1.52],[cave.endX-.31,cave.z+.85]]) {
    for (let i = 0; i < 4; i++) {
      const gem = part(solid, quartz, crystal, x + random() * .24, cave.y + .02, z + random() * .18,
        .07 + random() * .10, .24 + random() * .34, .13);
      gem.rotation.z = (random() - .5) * .60;
    }
  }
  const mistGeometry = new T.BufferGeometry();
  const motes = Array.from({length: 33}, () => [cave.startX + random() * 1.45, random(), cave.z + (random() - .5) * 2.95]).flat();
  mistGeometry.setAttribute("position", new T.Float32BufferAttribute(motes, 3));
  const mistMaterial = new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { clock: { value: 0 } },
    vertexShader: `
      uniform float clock;
      varying float veil;
      void main() {
        float p = fract(position.y + clock * .16);
        vec3 drift = vec3(position.x + sin(p * 6.28) * .26, .54 + (1.-p) * 2.1, position.z + p * .34);
        vec4 view = modelViewMatrix * vec4(drift, 1.);
        veil = sin(p * 3.1416);
        gl_PointSize = clamp(43. / max(-view.z, 1.), 2., 22.);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float veil;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(.66, .86, .87, .14 * veil * pow(max(0., 1. - d), 2.));
      }`,
  });
  const mist = new T.Points(mistGeometry, mistMaterial);
  mist.frustumCulled = false;
  freezeLocalTransform(mist);
  scene.add(mist);
  tracked.add(mistGeometry);
  tracked.add(mistMaterial);

  const ropeRails = [[], []];
  function lantern(x, y, z) {
    beam(cedar, x, y + .15, z, .21, .085, .21);
    beam(glass, x, y, z, .135, .23, .135);
    beam(cedar, x, y - .14, z, .18, .055, .18);
  }
  for (let i = 1; i < canopyRoute.length; i++) {
    const [ax, az, ay] = canopyRoute[i - 1], [bx, bz, by] = canopyRoute[i];
    const dx = bx - ax, dz = bz - az, run = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const count = Math.ceil(run / .34);
    for (let j = 0; j < count; j++) {
      const f = (j + .5) / count;
      const plank = beam(wood, ax + dx * f, ay + (by - ay) * f - .072, az + dz * f, run / count + .012, .144, canopyWidth * 2.18);
      plank.rotation.set(0, yaw, 0, "YXZ");
      plank.rotateZ(Math.atan2(by - ay, run));
    }
    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, nx = -dz / run * side, nz = dx / run * side;
      const x = ax + nx * 1.1, z = az + nz * 1.1;
      const rail = ropeRails[s];
      if (i === 1) rail.push([x, ay + .83, z]);
      rail.push([x + dx * .5, (ay + by) * .5 + .68, z + dz * .5]);
      rail.push([bx + nx * 1.1, by + .83, bz + nz * 1.1]);
      beam(bark, x, ay + .36, z, .16, 1.14, .16);
      const railSteps = Math.max(2, Math.ceil(run / .45));
      for (let step = 0; step <= railSteps; step++) {
        const f = step / railSteps;
        colliders.push([ax + dx * f + nx * 1.18, az + dz * f + nz * 1.18, .22]);
      }
      const floor = ground(x, z);
      if (ay > floor + .33) beam(bark, x, (ay + floor) * .5 - .2, z, .26, ay - floor + .4, .26);
      if (s === i % 2) lantern(x, ay + 1.16, z);
    }
  }
  for (const rail of ropeRails) {
    stroke(solid, rope, rail, .036, 125);
    stroke(solid, rope, rail.map(([x, y, z]) => [x, y - .36, z]), .028, 125);
  }

  const { x, y, z, radius } = canopyPavilion;
  colliders.push([x,z,.48]);
  const platform = new T.CylinderGeometry(radius + .08, radius - .13, .31, 28);
  part(solid, platform, wood, x, y - .155, z);
  for (let i = 0; i < 6; i++) {
    const angle = (i + .18) / 6 * Math.PI * 2;
    const px = x + Math.sin(angle) * 2.23, pz = z + Math.cos(angle) * 2.23;
    const floor = ground(px,pz);
    beam(bark, px, (floor + y + 2.72) / 2, pz, .23, y + 2.72 - floor, .23);
    colliders.push([px, pz, .24]);
    if (i % 2 === 0) lantern(px, y + 2.1, pz);
  }
  const roof = turned([[3.04,0],[2.83,.12],[2.34,.34],[1.81,.66],[1.19,.91],[.63,1.08],[.12,1.23],[0,1.21]], 6);
  part(solid, roof, tile, x, y + 2.60, z).rotation.y = .22;
  const roofSeal = new T.TorusGeometry(2.94, .061, 6, 6);
  part(solid, roofSeal, cedar, x, y + 2.624, z).rotation.set(Math.PI / 2, 0, .22);
  part(solid, sphere, glass, x, y + 3.93, z, .13, .18, .13);
  part(solid, turned([[0,0],[.42,0],[.44,.08],[.34,.15],[.34,.60],[.55,.66],[.55,.72],[0,.72]]), slate, x, y, z);

  // An old tree anchors the curve without blocking the walkway.
  const trunkFloor = ground(38.7,-44.25);
  colliders.push([38.7,-44.25,.82]);
  const trunk = [[38.7,trunkFloor-.3,-44.25],[38.85,trunkFloor+4,-44.34],[39.2,y+1.9,-44.55],[38.8,y+6,-45]];
  stroke(solid, bark, trunk, .71, 22, 11);
  const leaves = matte(0x537557, { vertexColors: true });
  for (const [dx, dz, h] of [[-2,0,5.1],[1.9,-2,6.0],[2,1.6,5.8],[0,.7,6.8],[-1.7,-1.8,6.33]]) {
    stroke(solid, bark, [[39,y+.7,-44.6],[39+dx*.5,y+3.7,-44.6+dz*.5],[39+dx,y+h,-44.6+dz]], .25, 12);
    part(solid, sphere, leaves, 39+dx,y+h,-44.6+dz, 2.1, 1.48, 2.12);
  }
  mergeRigidParts(solid, solid.children.slice(), tracked);
  freezeLocalTransform(solid);
  const display = new T.Group();
  display.name = "Pavilion handpan";
  display.position.set(x, y + .91, z);
  display.rotation.x = -Math.PI / 2;
  display.scale.setScalar(1.46);
  addHandpanModel(display);
  mergeRigidParts(display, display.children.slice(), tracked);
  freezeLocalTransform(display);
  scene.add(display);

  return t => {
    display.visible = !save?.data.music.unlockedInstruments.includes("handpan");
    mistMaterial.uniforms.clock.value = reducedMotion.matches ? 0 : t;
  };
}

