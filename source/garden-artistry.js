import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fitModel } from "./scene-model-placement.js";
import { registerAttachedLight } from "./light-pool.js";
import { clamp, moonGate, riverHalfWidth, riverX, rng, southPaths, tarotStand, walkHeight, waterfalls } from "./terrain.js";
import { matte, part, stroke, turned } from "./sculpt-kit.js";
import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

const turn = Math.PI * 2;
const gateRadius = 1.66, gateSpring = 1.44, threshold = .024;
const wings = [
  [[-37.51, 26.49], [-38.38, 23.62], [-44.5, 21.5]],
  [[-37.09, 30.55], [-38.6, 34.5], [-45, 36]],
];
const forecourtAnchors = [[-44.8, 21.31], [-45.35, 36.11]];
const entryScreen = { x: -33.4, z: 28.4, yaw: moonGate.yaw };
const corridorRoute = [[-31.5, 25.8], [-27, 22.2], [-23.5, 22.2], [-21, 20.6], [-16, 20.6], [-13.4, 22.2]];
const corridorHalfWidth = 1.43;
const [[forkX, forkZ], [bendX, bendZ]] = southPaths[0];
const junction = { x: forkX, z: forkZ, yaw: Math.atan2(bendX - forkX, bendZ - forkZ) };
const terrace = { west: 2.45, north: bendZ - 1.9, south: bendZ + 1.9 };
const terraceEdge = z => riverX(z) - riverHalfWidth(z) - .32;
const screenEnds = [-3.86, 5.10];
const screenDepth = x => -3.84 + .066 * x ** 2 + .026 * Math.max(0, x) ** 2;
// Each row gives the two edges of a shared paving joint.
const gateRows = [
  [-.73, .82, 4.75], [-.86, .89, 3.82], [-.95, .91, 2.83], [-.97, .87, 1.83],
  [-.84, .79, .82], [-.73, .74, -.05], [-.92, .54, -1.03], [-1.51, -.17, -2.02],
  [-2.20, -.96, -3.01], [-2.65, -1.39, -3.99], [-2.56, -1.24, -4.76], [-2.72, -1.50, -5.64],
];
const southFlankRows = [
  [.22, .95, -.85], [.91, 1.85, -1.82], [1.59, 2.52, -2.63],
  [1.98, 2.85, -3.48], [1.98, 2.82, -4.39], [1.72, 2.56, -5.22], [1.50, 2.31, -6.14],
];
const nookRows = [
  [-1.24, 1.93, .44], [-1.67, 2.57, 1.09], [-1.54, 2.72, 1.80], [-1.09, 2.74, 2.54],
  [-.43, 2.82, 3.25], [.30, 2.95, 3.91], [1.14, 3.18, 4.54], [1.91, 3.53, 5.14],
];
const scholarPeaks = [
  [-2.71, -1.86, .65, 2.63, .56, -.21], [-.20, -2.94, .68, 3.12, .61, .24],
  [.96, -2.77, .65, 2.66, .65, -.18], [2.21, -2.27, .72, 2.07, .64, .23],
  [3.30, -1.48, .70, 1.42, .56, -.19], [3.69, -.62, .56, .68, .43, .12],
];

function plan(origin, x, z) {
  const sin = Math.sin(origin.yaw), cos = Math.cos(origin.yaw);
  const px = origin.x + x * cos + z * sin, pz = origin.z - x * sin + z * cos;
  return { x: px, z: pz, y: walkHeight(px, pz) };
}

function gardenLocal(origin, x, z) {
  const dx = x - origin.x, dz = z - origin.z;
  const sin = Math.sin(origin.yaw), cos = Math.cos(origin.yaw);
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

const lanterns = [
  { ...plan(moonGate, 2.63, .99), scale: .82 },
  { ...plan(tarotStand, -2.13, .63), scale: .90 },
  { ...plan(tarotStand, 3.58, 2.14), scale: .78 },
];
const rockerPoint = plan(tarotStand, 2.27, -.14);
export const gardenLandmarks = { lanterns, rocker: rockerPoint };

function alongRoute(route, x, z, radius) {
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) < radius) return true;
  }
  return false;
}

function pavingClearance(rows, x, z, margin) {
  for (let i = 1; i < rows.length; i++) {
    const [l0, r0, z0] = rows[i - 1], [l1, r1, z1] = rows[i];
    if (z < Math.min(z0, z1) - margin || z > Math.max(z0, z1) + margin) continue;
    const t = clamp((z - z0) / (z1 - z0), 0, 1);
    if (x > T.MathUtils.lerp(l0, l1, t) - margin && x < T.MathUtils.lerp(r0, r1, t) + margin) return true;
  }
  return false;
}

export function gardenClearance(x, z, padding = 0) {
  if (x < -47 - padding || x > 8 + padding || z < 17 - padding || z > 38 + padding) return false;
  if (z > terrace.north - padding && z < terrace.south + padding &&
      x > terrace.west - padding && x < terraceEdge(z) + .22 + padding) return true;
  if (wings.some(wing => alongRoute(wing, x, z, .66 + padding)) ||
      forecourtAnchors.some(([ax, az]) => Math.hypot(x - ax, z - az) < 1.4 + padding)) return true;
  if (x > -45 - padding && x < -37.25 + padding &&
      z > 24.1 - padding && z < 33.2 + padding) return true;
  const [ex, ez] = gardenLocal(entryScreen, x, z);
  if (Math.abs(ex) < 1.66 + padding && Math.abs(ez) < .79 + padding) return true;
  const [jx, jz] = gardenLocal(junction, x, z);
  if (Math.abs(jx) < 2.04 + padding && Math.abs(jz) < 1.91 + padding) return true;
  if (alongRoute(corridorRoute, x, z, corridorHalfWidth + .23 + padding)) return true;
  if (alongRoute([[-36.5, 28.45], [-35, 27.42], [-33.6, 26.48], corridorRoute[0]], x, z, .8 + padding) ||
      alongRoute([[-36.5, 28.45], [-35.35, 29.73], [-33.9, 30.57], [-31, 29.8]], x, z, .73 + padding)) return true;
  const [gx, gz] = gardenLocal(moonGate, x, z);
  if (Math.abs(gx) < 2.25 + padding && Math.abs(gz) < .64 + padding) return true;
  const [sx, sz] = gardenLocal(tarotStand, x, z);
  if (sx > screenEnds[0] - 1 - padding && sx < screenEnds[1] + 1 + padding &&
      sz > screenDepth(sx) - 1.4 - padding && sz < 1.3 + padding) return true;
  if (Math.hypot(sx - 3.58, sz - 2.14) < .64 + padding) return true;
  return pavingClearance(gateRows, gx, gz, .31 + padding) ||
    pavingClearance(southFlankRows, gx, gz, .22 + padding) ||
    pavingClearance(nookRows, sx, sz, .29 + padding);
}

export function gardenSightClearance(x, z, padding = 0) {
  // Preserve the fan from the terrace to the falls while leaving the entrance view screened.
  if (x >= terrace.west && x < riverX(z) &&
      z > waterfalls[0][0] - .55 - padding && z < waterfalls.at(-1)[0] + .55 + padding) return true;
  const [across, forward] = gardenLocal(tarotStand, x, z);
  if (forward >= 0 && Math.hypot(across, forward) < 3.5 + padding &&
      Math.abs(across) < .54 + forward * .65 + padding) return true;
  return forward > 2 && forward < 9.7 + padding && Math.abs(across) < 1.85 + padding;
}

function polygon(points) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  shape.closePath();
  return shape;
}

function relief(shape, depth, bend = () => 0) {
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - depth / 2 + bend(pos.getX(i)));
  geo.computeVertexNormals();
  return geo;
}

function shadeGeometry(geo, base, variation, moss = 0) {
  const pos = geo.attributes.position, colors = [];
  const stone = new T.Color(base), lichen = new T.Color("#63834e"), tint = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const veins = Math.sin(y * 23 - x * 4 + z * 5) * .38 + Math.sin(x * 8 + z * 12 + y * 5) * .32;
    const patch = Math.sin(7 * x + 6 * z) * .32 + Math.cos(4.8 * y - x * 7 + z) * .38 + .23;
    tint.copy(stone).lerp(lichen, moss * clamp(patch + .25 - y * .17, 0, 1));
    tint.multiplyScalar(1 + variation * (veins + .25 * Math.cos(x * 17 + y * 11)));
    colors.push(tint.r, tint.g, tint.b);
  }
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return geo;
}

function plasterMaterial(plasterTex, pbr) {
  const material = matte("#ebe5d8", {
    roughness: .93,
    envMapIntensity: .24,
    ...(pbr ?? (plasterTex ? { bumpMap: plasterTex, bumpScale: .02 } : {})),
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 gardenPlaster;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ngardenPlaster = position;",
    );
    shader.fragmentShader = "varying vec3 gardenPlaster;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      vec3 p = gardenPlaster;
      float wash = sin(p.x * 7.0 + p.y * 3.1) * cos(p.y * 13.0 - p.z * 4.0);
      float grain = sin(p.x * 89.0 + p.z * 57.0) * cos(p.y * 111.0 - p.x * 44.0);
      float patina = (1.0 - smoothstep(.12, 1.17, p.y + wash * .22)) * .17;
      diffuseColor.rgb *= vec3(1.0 - patina * .68, 1.0 - patina * .52, 1.0 - patina)
        * (.96 + wash * .043 + grain * .022);`,
    );
  };
  return material;
}

function stoneMaterial() {
  const material = matte("#ffffff", { vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 gardenStone;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ngardenStone = position;",
    );
    shader.fragmentShader = "varying vec3 gardenStone;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      vec3 s = gardenStone;
      float pitting = sin(s.x * 76.0 + s.y * 41.0) * cos(s.y * 59.0 - s.z * 63.0);
      float strata = sin(s.y * 34.0 + s.x * 5.0 + .65 * sin(s.z * 17.0 + s.x * 23.0));
      float seams = smoothstep(.86, 1.0, strata) * .078;
      diffuseColor.rgb *= .96 + pitting * .048 - seams;`,
    );
  };
  return material;
}

function solid(parent, geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = part(parent, geometry, material, x, y, z, sx, sy, sz);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function finish(group, track) {
  const meshes = group.children.filter(child => child.isMesh);
  mergeRigidParts(group, meshes, track);
  for (const mesh of group.children.filter(child => child.isMesh)) {
    track.add(mesh.geometry);
    track.add(mesh.material);
  }
  freezeLocalTransform(group);
}

function mount(scene, position, yaw, name) {
  const group = new T.Group();
  group.name = name;
  group.rotation.y = yaw;
  group.position.set(position.x, position.y, position.z);
  scene.add(group);
  return group;
}

function beam(parent, box, material, from, to, width, depth) {
  const a = new T.Vector3(...from), b = new T.Vector3(...to), center = a.clone().lerp(b, .5);
  const mesh = solid(parent, box, material, ...center.toArray(), width, a.distanceTo(b), depth);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
  return mesh;
}

function coping(start, end, height, bend, breadth, tiles) {
  const p = [], colors = [], indices = [];
  const tile = new T.Color("#3b4b53"), glaze = new T.Color("#617773");
  const cols = tiles * 5, rows = 12;
  for (let i = 0; i <= cols; i++) {
    const x = T.MathUtils.lerp(start, end, i / cols);
    const roll = ((1 + Math.cos(i / 5 * turn)) / 2) ** 2;
    const seam = i % 5 === 2 ? .89 : 1;
    for (let j = 0; j <= rows; j++) {
      const side = 2 * j / rows - 1, edge = Math.abs(side);
      p.push(x, height(x) + .28 * (1 - Math.sqrt(edge)) + roll * .065 - .075 * edge ** 3,
        bend(x) + breadth * side);
      const shine = .13 + roll * .19 + .04 * Math.sin(i * 2.23 + j);
      const color = tile.clone().lerp(glaze, shine).multiplyScalar(seam);
      colors.push(color.r, color.g, color.b);
      if (i < cols && j < rows) {
        const a = i * (rows + 1) + j, b = a + rows + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function windowOutline(x, y, w, h, clip) {
  return [[-w + clip, -h], [w - clip, -h], [w, -h + clip], [w, h - clip],
    [w - clip, h], [-w + clip, h], [-w, h - clip], [-w, -h + clip]].map(([u, v]) => [x + u, y + v]);
}

function addWallRoof(group, materials, start, end, height, bend, breadth) {
  const { darkTile, tileTint } = materials;
  const count = Math.ceil((end - start) * 6);
  solid(group, coping(start, end, height, bend, breadth, count), tileTint);
  const top = Array.from({ length: count + 1 }, (_, i) => {
    const x = T.MathUtils.lerp(start, end, i / count);
    return [x, height(x) + .018];
  });
  const bottom = top.map(([x, y]) => [x, y - .15]).reverse();
  solid(group, relief(polygon([...top, ...bottom]), breadth * 1.38, bend), darkTile);
  for (const [offset, radius] of [[.307, .067], [.246, .033]]) {
    stroke(group, darkTile, top.map(([x, y]) => [x, y + offset, bend(x)]), radius, count * 2, 7);
  }
}

function addLattice(group, box, wood, bend, cx, cy, w, h, clip) {
  const trace = (points, width, offset = 0) => {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points.slice(i - 1, i + 1).map(([x, y]) => [x, y, bend(x) + offset]);
      beam(group, box, wood, a, b, width, .051);
    }
  };
  for (const face of [-1, 1]) {
    const frame = windowOutline(cx, cy, w + .025, h + .025, clip);
    const inner = windowOutline(cx, cy, w - .030, h - .030, clip);
    trace([...frame, frame[0]], .049, face * .201);
    trace([...inner, inner[0]], .032, face * .145);
  }
  const motif = points => points.map(([x, y]) => [cx + x * w, cy + y * h]);
  for (const x of [-.48, 0, .48]) {
    trace(motif([[x - .24, 0], [x, .50], [x + .24, 0], [x, -.50], [x - .24, 0]]), .026);
  }
  trace(motif([[-.99, 0], [.99, 0]]), .031);
  for (const x of [-.66, -.24, .24, .66]) trace(motif([[x, -.88], [x, .88]]), .025);
}

function addWallPanel(group, materials, box, origin, colliders, { start, end, bend, floor, top, eave, windows, breadth }) {
  const count = Math.ceil((end - start) / .14);
  const samples = Array.from({ length: count + 1 }, (_, i) => T.MathUtils.lerp(start, end, i / count));
  const outline = polygon([
    ...samples.map(x => [x, floor(x) - .29]),
    ...samples.slice().reverse().map(x => [x, top(x)]),
  ]);
  for (const [x, lift, w, h, clip] of windows) {
    const y = floor(x) + lift;
    const aperture = new T.Path(windowOutline(x, y, w, h, clip).map(point => new T.Vector2(...point)));
    aperture.closePath();
    outline.holes.push(aperture);
    addLattice(group, box, materials.wood, bend, x, y, w, h, clip);
  }
  solid(group, relief(outline, .399, bend), materials.plaster);
  const colors = ["#69777b", "#7c8a8b", "#879292", "#737f7f"];
  for (let course = 0; course < 3; course++) {
    const stones = Math.ceil((end - start) / .49);
    const y = -.17 + .155 * course;
    for (let i = 0; i < stones; i++) {
      const a = T.MathUtils.lerp(start, end, i / stones) + .006;
      const b = T.MathUtils.lerp(start, end, (i + 1) / stones) - .006;
      const low = floor(a) + y, high = floor(b) + y;
      const block = polygon([[a, low], [b, high], [b, high + .143], [a, low + .147]]);
      solid(group, shadeGeometry(relief(block, .50, bend), colors[(i + course * 3) % 4], .25, .51),
        materials.stoneTint);
    }
  }
  const cap = samples.map(x => [x, floor(x) + .292]);
  solid(group, relief(polygon([...cap, ...cap.slice().reverse().map(([x, y]) => [x, y + .059])]),
    .56, bend), materials.stone);
  addWallRoof(group, materials, start - .055, end + .055, eave, bend, breadth);
  for (const x of samples) {
    const point = plan(origin, x, bend(x));
    colliders.push([point.x, point.z, .23]);
  }
}

function addCourtyardScreen(scene, materials, box, track, colliders) {
  const origin = plan(tarotStand, 0, 0);
  const screen = mount(scene, origin, tarotStand.yaw, "Curved courtyard lattice screen");
  const [start, end] = screenEnds;
  const floor = x => plan(tarotStand, x, screenDepth(x)).y - origin.y;
  const top = x => floor(x) + 1.25 + .065 * Math.cos(x * .7);
  const eave = x => top(x) + .04 + .15 * (Math.abs(x - .62) / 4.48) ** 10;
  addWallPanel(screen, materials, box, tarotStand, colliders, {
    start, end, bend: screenDepth, floor, top, eave, breadth: .34,
    windows: [[-3.03, .80, .38, .25, .115], [3.89, .81, .43, .25, .12]],
  });
  finish(screen, track);
}

function addGate(scene, materials, box, track, colliders) {
  const origin = plan(moonGate, 0, 0);
  const gate = mount(scene, origin, moonGate.yaw, "Moon gate and lattice walls");
  const { plaster, stone, stoneTint } = materials;
  const cut = Math.asin((threshold - gateSpring) / gateRadius);
  const left = Math.PI - cut, right = cut;
  const arch = (angle, radius = gateRadius) => [radius * Math.cos(angle), gateSpring + radius * Math.sin(angle)];
  const opening = Array.from({ length: 65 }, (_, i) => arch(T.MathUtils.lerp(left, right, i / 64)));
  const roofHeight = x => 3.46 + .17 * (Math.abs(x) / 2.24) ** 8 + .04 * Math.cos(x * 1.22);
  const crown = Array.from({ length: 25 }, (_, i) => {
    const x = 2.13 - i * 4.26 / 24;
    return [x, roofHeight(x) + .025];
  });
  solid(gate, relief(polygon([[-2.13, -.54], [-.87, -.54], ...opening, [.87, -.54], [2.13, -.54], ...crown]), .49), plaster);

  // Radial joints are actual seams in the bluestone surrounding the doorway.
  for (let i = 0; i < 29; i++) {
    const start = T.MathUtils.lerp(right, left, i / 29) + .0015;
    const end = T.MathUtils.lerp(right, left, (i + 1) / 29) - .0015;
    const points = [];
    for (const [radius, a, b] of [[gateRadius, start, end], [gateRadius + .19, end, start]]) {
      for (let j = 0; j <= 3; j++) {
        const [x, y] = arch(T.MathUtils.lerp(a, b, j / 3), radius);
        points.push([x, Math.max(threshold, y)]);
      }
    }
    const tint = ["#747d80", "#818b8c", "#717b7c", "#8a9190"][i % 4];
    solid(gate, shadeGeometry(relief(polygon(points), .65), tint, .14, .34), stoneTint);
  }
  for (const face of [-1, 1]) {
    stroke(gate, stone, opening.filter((_, i) => i % 2 === 0)
      .map(([x, y]) => [x * 1.017, y + (y - gateSpring) * .017, face * .341]), .024, 54, 5);
  }
  addWallRoof(gate, materials, -2.26, 2.26, roofHeight, () => 0, .51);

  for (const side of [-1, 1]) {
    for (let x = 1.11; x < 2.10; x += .19) {
      const p = plan(moonGate, side * x, 0);
      colliders.push([p.x, p.z, .23]);
    }
  }
  finish(gate, track);
}

function addForecourt(scene, materials, box, track, colliders) {
  for (const wing of wings) {
    for (let i = 1; i < wing.length; i++) {
      const [x, z] = wing[i - 1], [endX, endZ] = wing[i];
      const length = Math.hypot(endX - x, endZ - z);
      const origin = { x, z, yaw: Math.atan2(z - endZ, endX - x) };
      const wall = mount(scene, plan(origin, 0, 0), origin.yaw, "Forecourt return wall");
      const floor = u => plan(origin, u, 0).y - wall.position.y;
      const top = u => floor(u) + (i === 1 ? 2.25 : 1.98) - .08 * u / length;
      addWallPanel(wall, materials, box, origin, colliders, {
        start: -.13, end: length + .14, floor, top, bend: () => 0, breadth: .36,
        eave: u => top(u) + .035 + .15 * clamp(u / length, 0, 1) ** 10,
        windows: [[length * .51, 1.12, .46, .34, .12]],
      });
      finish(wall, track);
    }
  }
  for (const [index, [x, z]] of forecourtAnchors.entries()) {
    const rock = mount(scene, { x, z, y: walkHeight(x, z) }, index * 1.8, "Forecourt wall anchor");
    solid(rock, crag(7 + index), materials.stoneTint, 0, .59, 0, .78, .83, .70);
    solid(rock, crag(3 + index), materials.stoneTint, -.61, .27, .35, .58, .38, .52);
    colliders.push([x, z, .66]);
    finish(rock, track);
  }

  const screen = mount(scene, plan(entryScreen, 0, 0), entryScreen.yaw, "Entrance screen wall");
  const floor = u => plan(entryScreen, u, 0).y - screen.position.y;
  const top = u => floor(u) + 1.98;
  addWallPanel(screen, materials, box, entryScreen, colliders, {
    start: -1.55, end: 1.55, floor, top, bend: () => 0, breadth: .38,
    eave: u => top(u) + .025 + .12 * (Math.abs(u) / 1.63) ** 8,
    windows: [[0, 1.33, .57, .38, .17]],
  });
  solid(screen, box, materials.stone, 0, .29, .28, .93, .15, .48);
  solid(screen, piercedPeak(), materials.stoneTint, 0, .71, .37, .36, .36, .24).rotation.z = -.23;
  // Close the eye-level slot behind the open lattice with an overlapping stone peak.
  solid(screen, crag(2.8), materials.stoneTint, .08, .99, -.31, .30, .51, .20);
  for (const [u, v, radius] of [[0, .39, .31], [.08, -.31, .25]]) {
    const { x, z } = plan(entryScreen, u, v);
    colliders.push([x, z, radius]);
  }
  finish(screen, track);
}

function slabGeometry(origin, x, z, width, depth, index) {
  const points = [], indices = [], taste = rng(34247 + index * 37);
  const outline = [[-1,-.28],[-.76,-.91],[.19,-1],[.88,-.70],[1,.17],[.67,.88],[-.32,1],[-.87,.63]];
  const a = (taste() - .5) * .64, cs = Math.cos(a), sn = Math.sin(a);
  const surface = (u, v, height) => {
    const px = x + u * cs - v * sn, pz = z + u * sn + v * cs;
    const p = plan(origin, px, pz);
    points.push(p.x, p.y + height, p.z);
  };
  surface(0, 0, threshold);
  const perimeter = outline.map(([u, v]) => [u * width * (.89 + taste() * .13), v * depth * (.9 + taste() * .14)]);
  for (const [scale, height] of [[.94, threshold], [1, -.015], [.99, -.13]]) {
    for (const [u, v] of perimeter) surface(u * scale, v * scale, height);
  }
  const n = perimeter.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(0, j + 1, i + 1);
    for (let row = 0; row < 2; row++) {
      const a = 1 + i + row * n, b = 1 + j + row * n;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return shadeGeometry(geo, ["#77858a", "#899698", "#717d83", "#879294"][index % 4], .25);
}

function addSlabs(scene, material, origin, rows, name, track) {
  const group = new T.Group();
  group.name = name;
  scene.add(group);
  for (let index = 1; index < rows.length; index++) {
    const [leftStart, rightStart, zStart] = rows[index - 1];
    const [leftEnd, rightEnd, zEnd] = rows[index];
    const left = (leftStart + leftEnd) / 2, right = (rightStart + rightEnd) / 2;
    const joint = T.MathUtils.lerp(left, right, index % 2 ? .43 : .57);
    const z = (zStart + zEnd) / 2, depth = Math.abs(zEnd - zStart) / 2;
    for (const [from, to, seed] of [[left, joint, index * 2], [joint, right, index * 2 + 1]]) {
      const geometry = slabGeometry(origin, (from + to) / 2, z, (to - from) / 2, depth, seed);
      part(group, geometry, material, 0, 0, 0).receiveShadow = true;
    }
  }
  finish(group, track);
}

function surfaceGrid(rows, columns, point) {
  const positions = [], indices = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= columns; j++) {
      positions.push(...point(i / rows, j / columns));
      if (i === rows || j === columns) continue;
      const a = i * (columns + 1) + j, b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addBluestoneFloor(group, materials, breaks, columns, point) {
  const colors = ["#77858a", "#899497", "#7f898c", "#6d7d81"];
  const floor = (v, u, lift) => {
    const [x, z] = point(v, u);
    return [x, walkHeight(x, z) + lift, z];
  };
  for (let i = 1; i < breaks.length; i++) {
    const from = breaks[i - 1], to = breaks[i];
    const at = v => T.MathUtils.lerp(from, to, v);
    solid(group, surfaceGrid(3, columns * 3, (v, u) => floor(at(v), u, .012)), materials.stone);
    for (let j = 0; j < columns; j++) {
      const slab = surfaceGrid(3, 3, (v, u) => floor(at(.013 + .974 * v), (j + .018 + .964 * u) / columns, .047));
      solid(group, shadeGeometry(slab, colors[(3 * i + j) % colors.length], .29, .15), materials.stoneTint);
    }
    for (const side of [0, 1]) {
      const skirt = surfaceGrid(3, 1, (v, u) => floor(at(v), side, .042 - .25 * Math.abs(side - (1 - u))));
      solid(group, shadeGeometry(skirt, colors[3], .3, .45), materials.stoneTint);
    }
  }
}

function addTileSurface(group, materials, rows, columns, point, tileCount, across) {
  const rolls = (v, u) => (.5 + .5 * Math.cos(turn * tileCount * (across ? u : v))) ** 2;
  const roof = surfaceGrid(rows, columns, (v, u) => {
    const [x, y, z] = point(v, u);
    return [x, y + .065 * rolls(v, u), z];
  });
  const colors = [];
  const slate = new T.Color("#3b5058"), celadon = new T.Color("#7d9d90");
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= columns; j++) {
      const color = slate.clone().lerp(celadon, .12 + .34 * rolls(i / rows, j / columns));
      color.multiplyScalar(1 - .10 * Math.cos((across ? i : j) * Math.PI / 2) ** 8);
      colors.push(color.r, color.g, color.b);
    }
  }
  roof.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  solid(group, roof, materials.tileTint);
  const ceiling = surfaceGrid(Math.ceil(rows / 4), Math.ceil(columns / 4), (v, u) => {
    const [x, y, z] = point(v, 1 - u);
    return [x, y - .045, z];
  });
  solid(group, ceiling, materials.soffit);
}

function addTimberColumn(group, materials, { box, cyl }, x, z, top, colliders) {
  const floor = walkHeight(x, z);
  solid(group, box, materials.stone, x, floor + .071, z, .34, .18, .34);
  solid(group, cyl, materials.stone, x, floor + .193, z, .161, .095, .161);
  solid(group, cyl, materials.lacquer, x, (floor + .23 + top) / 2, z, .121, top - floor - .23, .121);
  solid(group, box, materials.wood, x, top - .07, z, .31, .14, .26);
  colliders.push([x, z, .19]);
}

function addHangingLantern(group, materials, box, x, y, z, suspension, scale = 1) {
  const rim = turned([[0, -.24], [.18, -.24], [.22, -.19], [.20, -.15], [0, -.15]], 6);
  solid(group, rim, materials.lacquer, x, y, z, scale, scale, scale);
  solid(group, rim, materials.lacquer, x, y, z, scale, scale, scale).rotation.z = Math.PI;
  for (let i = 0; i < 6; i++) {
    const angle = i * turn / 6;
    solid(group, box, materials.wood, x + Math.sin(angle) * .18 * scale, y,
      z + Math.cos(angle) * .18 * scale, .023, .34 * scale, .023);
  }
  const paper = turned([[0, -.17], [.174, -.17], [.174, .17], [0, .17]], 6);
  solid(group, paper, materials.lanternPaper, x, y, z, scale, scale, scale).castShadow = false;
  beam(group, box, materials.lacquer, [x, y + .23 * scale, z], [x, suspension, z], .027, .027);
}

function addCorridor(scene, materials, primitives, track, colliders) {
  const group = mount(scene, { x: 0, y: 0, z: 0 }, 0, "Covered zigzag garden corridor");
  const { box } = primitives;
  const directions = corridorRoute.slice(1).map(([x, z], i) => {
    const [startX, startZ] = corridorRoute[i];
    return new T.Vector2(x - startX, z - startZ);
  });
  const distances = [0];
  for (const direction of directions) distances.push(distances.at(-1) + direction.length());
  const normals = directions.map(({ x, y }) => new T.Vector2(-y, x).normalize());
  const miters = corridorRoute.map((_, i) => {
    const before = normals[Math.max(0, i - 1)], after = normals[Math.min(i, normals.length - 1)];
    const miter = before.clone().add(after).normalize();
    return miter.divideScalar(miter.dot(after));
  });
  const length = distances.at(-1);
  const point = (distance, offset) => {
    const next = distances.findIndex(value => value >= distance && value > 0);
    const j = next < 0 ? distances.length - 1 : next;
    const a = j - 1, t = (distance - distances[a]) / (distances[j] - distances[a]);
    const x = T.MathUtils.lerp(corridorRoute[a][0], corridorRoute[j][0], t);
    const z = T.MathUtils.lerp(corridorRoute[a][1], corridorRoute[j][1], t);
    return [x + T.MathUtils.lerp(miters[a].x, miters[j].x, t) * offset,
      z + T.MathUtils.lerp(miters[a].y, miters[j].y, t) * offset];
  };
  const divisions = (start, end, count) => Array.from({ length: count }, (_, i) =>
    T.MathUtils.lerp(start, end, (i + 1) / count));
  const floorBreaks = [0], stations = [0];
  for (let i = 1; i < distances.length; i++) {
    const a = distances[i - 1], b = distances[i];
    floorBreaks.push(...divisions(a, b, Math.ceil((b - a) / .62)));
    stations.push(...divisions(a, b, Math.round((b - a) / 2.8)));
  }
  addBluestoneFloor(group, materials, floorBreaks, 4, (d, u) => point(d, (2 * u - 1) * corridorHalfWidth));
  const eave = d => walkHeight(...point(d, 0)) + 2.86;
  const roof = (d, u) => {
    const [x, z] = point(d, 1.79 * u);
    const side = Math.abs(u);
    const tip = Math.max(0, 1 - Math.min(d, length - d) / .9);
    return [x, eave(d) + .71 * (1 - side) ** 1.4 + .14 * side ** 8 + .16 * tip ** 3, z];
  };
  for (let i = 1; i < distances.length; i++) {
    const a = distances[i - 1], b = distances[i], tiles = Math.round((b - a) / .23);
    addTileSurface(group, materials, 6 * tiles, 24, (v, u) => roof(T.MathUtils.lerp(a, b, v), 2 * u - 1), tiles, false);
  }
  const roofSections = [0];
  for (let i = 1; i < distances.length; i++) {
    const a = distances[i - 1], b = distances[i];
    roofSections.push(...divisions(a, b, Math.ceil((b - a) / .39)));
  }
  const rafterEnd = (d, u) => {
    const p = roof(d, u);
    p[1] -= .082;
    return p;
  };
  for (const u of [-1, 0, 1]) {
    for (let i = 1; i < roofSections.length; i++) {
      const a = roof(roofSections[i - 1], u), b = roof(roofSections[i], u);
      beam(group, box, u === 0 ? materials.darkTile : materials.lacquer, a, b, .086, u === 0 ? .15 : .13);
    }
  }
  for (const d of roofSections) {
    for (const side of [-1, 1]) {
      beam(group, box, materials.wood, rafterEnd(d, 0), rafterEnd(d, side * .58), .056, .083);
      beam(group, box, materials.wood, rafterEnd(d, side * .58), rafterEnd(d, side), .056, .083);
    }
  }
  const timber = (d, side, y) => {
    const [x, z] = point(d, side);
    return [x, y, z];
  };
  for (const side of [-1, 1]) {
    // The first southern support is set back from the camp's crafting station.
    const posts = side < 0 ? stations : [.82, ...stations.slice(1)];
    for (const d of posts) {
      const [x, z] = point(d, side * 1.27);
      addTimberColumn(group, materials, primitives, x, z, eave(d) + .02, colliders);
      beam(group, box, materials.lacquer, [x, eave(d) - .12, z], rafterEnd(d, 0), .105, .15);
    }
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1], b = stations[i];
      const horizontal = (d, lift, offset = 1.27) => timber(d, side * offset, eave(d) + lift);
      beam(group, box, materials.lacquer, horizontal(a, -.09), horizontal(b, -.09), .16, .19);
      if (side > 0) continue;
      const rail = (d, lift, offset) => {
        const [x, z] = point(d, -offset);
        return [x, walkHeight(x, z) + lift, z];
      };
      beam(group, box, materials.lacquer, rail(a, .83, 1.41), rail(b, .83, 1.41), .085, .13);
      beam(group, box, materials.wood, rail(a, .39, 1.26), rail(b, .39, 1.26), .077, .11);
      const railSteps = Math.max(2, Math.ceil((b - a) / .45));
      for (let s = 1; s < railSteps; s++) {
        const [rx, rz] = point(T.MathUtils.lerp(a, b, s / railSteps), -1.35);
        colliders.push([rx, rz, .28]);
      }
      for (const d of divisions(a, b, 8).slice(0, -1)) {
        beam(group, box, materials.wood, rail(d, .30, 1.25), rail(d, .83, 1.41), .048, .06);
      }
      // The forest-facing transom uses linked fret diamonds above the lean rail.
      const dividers = divisions(a + .13, b - .13, 5);
      const lattice = (d, lift) => horizontal(d, lift, 1.31);
      beam(group, box, materials.wood, lattice(a, -.69), lattice(b, -.69), .052, .07);
      let start = a + .13;
      for (const end of dividers) {
        const center = (start + end) / 2;
        const diamond = [lattice(start, -.40), lattice(center, -.15), lattice(end, -.40),
          lattice(center, -.66), lattice(start, -.40)];
        for (let j = 1; j < diamond.length; j++) {
          beam(group, box, materials.wood, diamond[j - 1], diamond[j], .032, .045);
        }
        start = end;
      }
    }
  }
  for (let i = 1; i < stations.length; i += 2) {
    const d = (stations[i - 1] + stations[i]) / 2, [x, z] = point(d, 0);
    addHangingLantern(group, materials, box, x, eave(d) - .30, z, roof(d, 0)[1]);
  }
  finish(group, track);
}

function addJunctionPavilion(scene, materials, primitives, track, colliders) {
  const group = mount(scene, { x: 0, y: 0, z: 0 }, 0, "Open four-column junction pavilion");
  const { box } = primitives;
  const center = plan(junction, 0, 0);
  const point = (x, y, z) => {
    const p = plan(junction, x, z);
    return [p.x, y, p.z];
  };
  const eave = center.y + 3.31;
  addBluestoneFloor(group, materials, [0, .17, .34, .5, .66, .83, 1], 6,
    (v, u) => {
      const p = plan(junction, (1 - 2 * u) * 2.03, (2 * v - 1) * 1.90);
      return [p.x, p.z];
    });
  for (const x of [-1.79, 1.79]) {
    for (const z of [-1.57, 1.57]) {
      const p = plan(junction, x, z);
      addTimberColumn(group, materials, primitives, p.x, p.z, eave, colliders);
    }
  }
  for (let face = 0; face < 4; face++) {
    const angle = face * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle);
    const turnPoint = (x, y, z) => point(x * c + z * s, y, -x * s + z * c);
    const roof = (v, u) => {
      const edge = 1 - 2 * u, span = .028 + 2.31 * v;
      return turnPoint(edge * span, eave + 1.12 * (1 - v) ** 1.42
        + v ** 8 * (.08 + .32 * Math.abs(edge) ** 5), span);
    };
    addTileSurface(group, materials, 24, 120, roof, 20, true);
    const hip = Array.from({ length: 11 }, (_, i) => roof(i / 10, 0));
    stroke(group, materials.darkTile, hip, .063, 16, 7);
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const underside = v => {
        const p = roof(v, u);
        p[1] -= .081;
        return p;
      };
      beam(group, box, materials.lacquer, underside(.12), underside(.65), .055, .071);
      beam(group, box, materials.wood, underside(.65), underside(1), .055, .071);
    }
    for (let i = 1; i <= 12; i++) {
      beam(group, box, materials.lacquer, roof(1, (i - 1) / 12), roof(1, i / 12), .076, .105);
    }
    const plate = face % 2 ? [1.57, 1.79] : [1.79, 1.57];
    beam(group, box, materials.lacquer, turnPoint(-plate[0], eave - .09, plate[1]),
      turnPoint(plate[0], eave - .09, plate[1]), .20, .17);
    const bearing = plate[1] / 2.338;
    for (const sign of [-1, 1]) {
      const support = turnPoint(sign * plate[0] * .81, eave - .09, plate[1]);
      const seat = roof(bearing, sign > 0 ? .12 : .88);
      seat[1] -= .045;
      beam(group, box, materials.wood, support, seat, .17, .19);
    }
  }
  const finial = turned([[0, 0], [.24, 0], [.24, .095], [.12, .18], [.145, .27],
    [.09, .33], [0, .43]], 12);
  solid(group, finial, materials.darkTile, center.x, eave + 1.05, center.z);
  beam(group, box, materials.lacquer, point(-1.79, eave - .01, 0), point(1.79, eave - .01, 0), .15, .16);
  addHangingLantern(group, materials, box, center.x, eave - .48, center.z, eave, 1.24);
  finish(group, track);
}

function addWaterfallTerrace(scene, materials, box, track, colliders, lightPool) {
  const group = mount(scene, { x: 0, y: 0, z: 0 }, 0, "Bluestone waterfall viewing terrace");
  const point = (v, u) => {
    const z = T.MathUtils.lerp(terrace.north, terrace.south, u);
    return [T.MathUtils.lerp(terrace.west, terraceEdge(z), v), z];
  };
  addBluestoneFloor(group, materials, [0, .14, .29, .43, .57, .71, .86, 1], 6, point);
  const at = (v, u, lift) => {
    const [x, z] = point(v, u);
    return [x, walkHeight(x, z) + lift, z];
  };
  const curbStone = shadeGeometry(box.clone(), "#798786", .33, .59);
  for (const side of [0, 1]) {
    for (let i = 1; i <= 6; i++) {
      const start = (i - 1) / 6, end = i / 6;
      beam(group, curbStone, materials.stoneTint, at(start + .008, side, .12),
        at(end - .008, side, .12), .19, .24);
      beam(group, box, materials.stone, at(start + .008, side, .23), at(end - .008, side, .23), .075, .29);
    }
    const inner = side === 0 ? .20 : .80;
    for (const u of [side, inner]) {
      const [x, y, z] = at(.985, u, .29);
      solid(group, shadeGeometry(box.clone(), "#778381", .26, .6), materials.stoneTint, x, y, z, .23, .51, .23);
      solid(group, box, materials.stone, x, y + .27, z, .31, .095, .31);
      colliders.push([x, z, .17]);
    }
    for (const lift of [.19, .43]) {
      beam(group, box, materials.stone, at(.985, side, lift), at(.985, inner, lift), .13, .17);
    }
    for (let s = 1; s <= 3; s++) {
      const [rx, rz] = point(.985, T.MathUtils.lerp(side, inner, s / 4));
      colliders.push([rx, rz, .22]);
    }
  }
  const fascia = surfaceGrid(12, 1, (v, u) => at(1, v, -.332 + .38 * u));
  solid(group, shadeGeometry(fascia, "#697976", .34, .59), materials.stoneTint);
  finish(group, track);
  const [x, y, z] = at(.79, .91, .047);
  return addStoneLantern(scene, { x, y, z, scale: .69 }, materials, box, track, colliders, .13, lightPool);
}

function leafSpray(random, origin, direction, length) {
  const vertices = [], indices = [];
  const vector = new T.Vector3(Math.cos(direction), 0, Math.sin(direction));
  for (let i = 0; i < 9; i++) {
    const along = i / 9;
    const base = origin.clone().addScaledVector(vector, along * length);
    base.y += .17 * Math.sin(along * Math.PI);
    const angle = direction + (i % 2 ? 1 : -1) * (.57 + .90 * random());
    const leaf = new T.Vector3(Math.cos(angle), .35 - random() * .72, Math.sin(angle));
    const width = new T.Vector3(-leaf.z, 1.6 * (random() - .5), leaf.x);
    const size = (.24 + random() * .24) * (1 - along * .28);
    const mid = base.clone().addScaledVector(leaf, size * .48);
    const tip = base.clone().addScaledVector(leaf, size);
    tip.y -= size * .28;
    const offset = vertices.length / 3;
    for (const point of [base, mid.clone().addScaledVector(width, size * .16),
      mid.clone().add(new T.Vector3(0, size * .064, 0)), tip, mid.addScaledVector(width, -size * .16)]) {
      vertices.push(point.x, point.y, point.z);
    }
    indices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2,
      offset, offset + 2, offset + 4, offset + 2, offset + 3, offset + 4);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return shadeGeometry(geo, "#6c9452", .36);
}

function addBamboo(scene, origin, x, z, count, height, seed, materials, primitives, track) {
  const random = rng(seed);
  const root = mount(scene, plan(origin, x, z), origin.yaw, "Bamboo foliage");
  const crown = new T.Group();
  root.add(crown);
  const { culm, rings, leaves } = materials;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399, spread = Math.sqrt(i / count) * .64;
    const px = Math.cos(angle) * spread, pz = Math.sin(angle) * spread;
    const floor = plan(origin, x + px, z + pz).y - root.position.y;
    const tall = height * (.74 + random() * .35), radius = .033 + random() * .017;
    const lean = new T.Vector3((random() - .5) * .63, tall, (random() - .5) * .59);
    const base = new T.Vector3(px, floor - .065, pz), top = base.clone().add(lean);
    const axis = lean.clone().normalize();
    const stem = part(crown, primitives.cyl, culm, ...base.clone().lerp(top, .5).toArray(), radius, lean.length(), radius);
    stem.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis);
    for (let joint = 1; joint <= 8; joint++) {
      const upper = joint / 9, p = base.clone().lerp(top, upper);
      const node = part(crown, primitives.cyl, rings, ...p.toArray(), radius * 1.045, .022, radius * 1.045);
      node.quaternion.copy(stem.quaternion);
      if (joint < 4 || (joint < 7 && random() < .36)) continue;
      const heading = random() * turn, reach = (.38 + random() * .38) * (1.26 - upper * .41);
      const tip = p.clone().add(new T.Vector3(Math.cos(heading) * reach, .15, Math.sin(heading) * reach));
      stroke(crown, culm, [p.toArray(), p.clone().lerp(tip, .42).add(new T.Vector3(0, .08, 0)).toArray(),
        tip.toArray()], .009, 5, 4);
      part(crown, leafSpray(random, p, heading, reach), leaves, 0, 0, 0);
    }
  }
  mergeRigidParts(crown, [...crown.children], track);
  for (const mesh of crown.children) track.add(mesh.geometry);
  freezeLocalTransform(root);
  return { root, crown, phase: random() * turn };
}

function crag(seed) {
  const geo = new T.SphereGeometry(1, 24, 18), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ridge = 1 + .12 * Math.sin(7 * x + 5 * z + seed) +
      .14 * Math.cos(8.5 * y + z * 3 + x) + .052 * Math.sin(22 * y - z * 9);
    pos.setXYZ(i, x * ridge + y * .21, y * (1 + (ridge - 1) * .34) - .16 * x,
      z * ridge + .07 * Math.cos(y * 11 + seed));
  }
  geo.computeVertexNormals();
  return shadeGeometry(geo, "#8c9794", .28, .62);
}

function piercedPeak() {
  // Four irregular contour rings run from the front shoulder through a genuine erosion hole.
  const p = [], indices = [], n = 72;
  const rings = [[.99, .43, 0], [.88, .73, 0], [.44, .62, .10], [.34, .17, .10],
    [.35, -.48, .07], [.48, -.69, .06], [.91, -.60, 0], [1, -.27, 0]];
  rings.forEach(([width, depth, shift], row) => {
    for (let i = 0; i < n; i++) {
      const a = i * turn / n, u = Math.cos(a), v = Math.sin(a);
      const crinkle = 1 + .13 * Math.sin(a * 5 + .36 * row) + .09 * Math.cos(a * 11 + row * .82);
      const x = u * width * crinkle * (.80 + .17 * Math.cos(a * 3)) + v * .26 + shift;
      const y = v * width * (1.12 + .18 * u) * crinkle + shift * .78;
      const z = depth * (.70 + .27 * Math.sin(a * 4 + .9)) + .075 * Math.sin(y * 22 + x * 3);
      p.push(x, y, z);
      const current = row * n + i, next = row * n + (i + 1) % n;
      const bottom = ((row + 1) % rings.length) * n;
      indices.push(current, next, bottom + i, next, bottom + (i + 1) % n, bottom + i);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return shadeGeometry(geo, "#828e89", .49, .57);
}

function addScholarRocks(scene, material, track, colliders) {
  for (const [index, [x, z, width, height, depth, angle]] of scholarPeaks.entries()) {
    const point = plan(tarotStand, x, z);
    const peak = mount(scene, point, tarotStand.yaw + angle, "Taihu scholar peak");
    const baseHeight = height * .29;
    solid(peak, crag(index + 2.2), material, -.09, baseHeight * .8, 0, width * 1.28, baseHeight, depth * 1.18);
    const crown = index === 0 || index === 2 ? piercedPeak() : crag(index + 5.4);
    solid(peak, crown, material, .05, height * .61, -.05, width, height * .36, depth).rotation.z = angle * .76;
    colliders.push([point.x, point.z, width * .90]);
    finish(peak, track);
  }
  for (const [x, z, w, h, d, angle] of [[-2.61, -1.08, .64, .41, .51, -.22], [-.69, -1.65, .58, .38, .46, .62]]) {
    const p = plan(tarotStand, x, z);
    const stone = mount(scene, p, tarotStand.yaw + angle, "Companion limestone");
    solid(stone, crag(w * 10), material, 0, h * .68, 0, w, h, d);
    finish(stone, track);
    colliders.push([p.x, p.z, w * .73]);
  }
  const tea = mount(scene, plan(tarotStand, 2.88, .93), tarotStand.yaw, "Low tea stone");
  solid(tea, crag(1.38), material, 0, .12, 0, .66, .205, .43);
  finish(tea, track);
}

function addStoneLantern(scene, point, { stone, stoneTint }, box, track, colliders, yaw, lightPool) {
  const root = mount(scene, point, yaw, "Carved garden lantern");
  root.scale.setScalar(point.scale);
  const masonry = new T.Group();
  masonry.name = root.name;
  root.add(masonry);
  const carved = (profile, sides) => solid(masonry, shadeGeometry(turned(profile, sides), "#8a9288", .25, .47), stoneTint);
  carved([[0,-.09],[.38,-.09],[.42,-.025],[.39,.075],[.31,.12],[.31,.19],
    [.22,.21],[.145,.30],[.114,.40],[.118,.78],[.16,.85],[.25,.88],[.26,.96],[0,.96]], 12);
  carved([[0,.88],[.23,.88],[.33,.924],[.34,.97],[.30,1.015],[.27,1.055],[0,1.055]], 8);
  for (const x of [-.20, .20]) for (const z of [-.20, .20]) {
    solid(masonry, box, stone, x, 1.238, z, .072, .39, .072);
  }
  for (let face = 0; face < 4; face++) {
    const a = face * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    const borderPoint = (u, v) => [u * c + .202 * s, v, -u * s + .202 * c];
    for (const side of [-1, 1]) {
      beam(masonry, box, stone, borderPoint(side * .17, 1.06), borderPoint(side * .066, 1.15), .036, .039);
      beam(masonry, box, stone, borderPoint(side * .17, 1.43), borderPoint(side * .066, 1.35), .036, .039);
    }
  }
  carved([[0,1.42],[.24,1.42],[.35,1.43],[.43,1.48],[.455,1.55],[.40,1.53],[.34,1.525],
    [.23,1.57],[.15,1.66],[.081,1.72],[0,1.73]], 8);
  carved([[0,1.71],[.13,1.71],[.136,1.754],[.09,1.794],[.085,1.84],[.05,1.89],[0,1.965]], 10);
  finish(masonry, track);
  const paper = matte("#b9aa93", { emissive: "#ffdca2", emissiveIntensity: 0, roughness: .64 });
  const core = part(root, turned([[.14,1.059],[.172,1.105],[.172,1.365],[.137,1.427]], 8), paper, 0, 0, 0);
  track.add(core.geometry);
  track.add(paper);
  freezeLocalTransform(core);
  let glow = 0;
  let modelLamp;
  registerAttachedLight(lightPool, root, `garden:${point.x}:${point.z}`, [0, 1.30, .32], "#ffdca2", 4.5, () => glow);
  freezeLocalTransform(root);
  colliders.push([point.x, point.z, .37 * point.scale]);
  const warm = new T.Color("#ffdca2"), unlit = new T.Color("#b9aa93");
  return {
    x: point.x, z: point.z, anchor: [point.x, point.y + point.scale * 1.27, point.z],
    override: null, amount: 0,
    setModel(source) {
      const model = fitModel(source, [1.02, 1.965, 1.02]);
      const firebox = model?.getObjectByName("LanternFirebox");
      if (!firebox?.isMesh) return;
      // The exported masonry encloses the firebox. Expose the lamp face.
      firebox.scale.x *= 1.36;
      firebox.scale.z *= 1.36;
      modelLamp = firebox.material;
      modelLamp.color.copy(paper.color);
      modelLamp.emissiveIntensity = paper.emissiveIntensity;
      masonry.visible = core.visible = false;
      root.add(model);
    },
    setGlow(value) {
      paper.color.copy(unlit).lerp(warm, value);
      if (modelLamp) {
        modelLamp.color.copy(paper.color);
        modelLamp.emissiveIntensity = value * 1.02;
      }
      paper.emissiveIntensity = value * 1.02;
      glow = value * 2.65;
    },
  };
}

function waterTube(radius, length) {
  return turned([[radius * .62, -length / 2], [radius, -length / 2], [radius, length / 2],
    [radius * .70, length / 2], [radius * .63, length / 2 - .035], [radius * .63, -length / 2]], 14);
}

function addRocker(scene, materials, primitives, track, colliders) {
  const { stoneTint, culm, rings, wood } = materials, { box, cyl } = primitives;
  const root = mount(scene, rockerPoint, tarotStand.yaw - .12, "Shishi-odoshi water rocker");
  const base = new T.Group();
  base.name = "Basin and bamboo feeder";
  root.add(base);
  const basin = turned([[0,-.11],[.54,-.11],[.64,-.015],[.70,.15],[.705,.246],[.685,.261],[.70,.28],
    [.717,.31],[.72,.34],[.67,.40],[.60,.41],
    [.55,.375],[.535,.23],[.445,.15],[0,.146]], 36);
  solid(base, shadeGeometry(basin, "#758580", .28, .58), stoneTint, .32, 0, .15);
  const random = rng(7648), pebble = new T.SphereGeometry(1, 8, 5);
  const pebbles = ["#53635d", "#495857", "#69746d"].map(color => matte(color));
  for (let i = 0; i < 24; i++) {
    const a = i * 2.399, r = (.22 + .29 * Math.sqrt(i / 24)) * (.88 + .12 * random());
    const p = solid(base, pebble, pebbles[i % 3], .32 + r * Math.cos(a), .19 + random() * .044,
      .15 + r * Math.sin(a), .037 + random() * .085, .035 + random() * .044, .052 + random() * .062);
    p.castShadow = false;
    p.rotation.y = random() * turn;
  }
  solid(base, crag(3.7), stoneTint, -.99, .24, .16, .39, .275, .33);
  for (const z of [.014, .29]) {
    solid(base, box, wood, -.46, .324, z, .145, .76, .105).rotation.z = -.13;
    solid(base, box, wood, -.44, .056, z, .45, .13, .16);
  }
  solid(base, cyl, wood, -.48, .688, .15, .043, .49, .043).rotation.x = Math.PI / 2;
  solid(base, cyl, culm, .24, .70, -.57, .075, 1.51, .075);
  for (const y of [.28, .64, .97, 1.31]) solid(base, cyl, rings, .24, y, -.57, .080, .022, .080);
  const feed = solid(base, waterTube(.054, .64), culm, .24, 1.397, -.272);
  feed.rotation.x = Math.PI / 2 + .12;
  const collar = solid(base, cyl, rings, .24, 1.418, -.46, .059, .044, .059);
  collar.rotation.copy(feed.rotation);
  finish(base, track);
  const pivot = new T.Group();
  pivot.name = "Hollow bamboo tube";
  pivot.position.set(-.48, .688, .15);
  root.add(pivot);
  const sleeve = solid(pivot, waterTube(.094, 1.34), culm, .06, 0, 0);
  sleeve.rotation.z = -Math.PI / 2;
  for (const x of [-.58, -.13, .31]) {
    const band = part(pivot, turned([[.094,-.012],[.101,-.008],[.101,.008],[.094,.012]], 14), rings, x, 0, 0);
    band.rotation.z = -Math.PI / 2;
  }
  const stop = part(pivot, cyl, rings, -.57, 0, 0, .072, .027, .072);
  stop.rotation.z = -Math.PI / 2;
  mergeRigidParts(pivot, [...pivot.children], track);
  const pool = matte("#365d55", { roughness: .24, metalness: .13, transparent: true, opacity: .74, depthWrite: false });
  const water = part(root, new T.CircleGeometry(.553, 40), pool, .32, .296, .15);
  water.rotation.x = -Math.PI / 2;
  water.renderOrder = 2;
  freezeLocalTransform(water);
  const glint = new T.MeshBasicMaterial({ color: "#a8e0cf", transparent: true, opacity: .48, depthWrite: false });
  const drops = new T.Group();
  root.add(drops);
  const dropGeo = new T.SphereGeometry(1, 7, 5);
  const feederCount = 6, spillCount = 8;
  const droplets = new T.InstancedMesh(dropGeo, glint, feederCount + spillCount);
  droplets.instanceMatrix.setUsage(T.DynamicDrawUsage);
  droplets.frustumCulled = false;
  freezeLocalTransform(droplets);
  drops.add(droplets);
  const drop = new T.Object3D();
  function setDrop(index, x, y, z, w, h, d) {
    drop.position.set(x, y, z);
    drop.scale.set(w, h, d);
    drop.updateMatrix();
    droplets.setMatrixAt(index, drop.matrix);
  }
  const rippleMaterial = new T.MeshBasicMaterial({ color: "#b5e5d6", transparent: true, opacity: .3, depthWrite: false });
  const ripple = part(drops, new T.RingGeometry(.91, 1, 30), rippleMaterial, .40, .302, .15);
  ripple.rotation.x = -Math.PI / 2;
  freezeLocalTransform(drops);
  freezeLocalTransform(root);
  const basinCenter = plan(tarotStand, 2.55, -.04);
  colliders.push([basinCenter.x, basinCenter.z, .65]);
  return {
    x: rockerPoint.x, z: rockerPoint.z, anchor: [rockerPoint.x, rockerPoint.y + .84, rockerPoint.z],
    animate(time, age, calm, near) {
      drops.visible = near && !calm;
      if (!near) return;
      const tipped = age < .58 ? T.MathUtils.smoothstep(age, .02, .58) :
        1 - T.MathUtils.smoothstep(age, .94, 1.43);
      pivot.rotation.z = .30 - (calm ? 0 : .86 * tipped);
      if (calm) return;
      const angle = pivot.rotation.z;
      for (let i = 0; i < feederCount; i++) {
        const f = (time * 1.95 + i / feederCount) % 1;
        setDrop(i, .24 - f * .022, 1.348 - f * .43, .046 + f * .108, .010, .034, .010);
      }
      let count = feederCount;
      for (let i = 0; i < spillCount; i++) {
        const f = (age - .31 - i * .054) / .48;
        if (f >= 0 && f <= 1) setDrop(count++, -.48 + .73 * Math.cos(angle) + .40 * f,
          .688 + .73 * Math.sin(angle) + .12 * f - .35 * f ** 2, .15 + Math.sin(i * 6) * .035 * f,
          .016 - i * .0007, .032, .014);
      }
      droplets.count = count;
      droplets.instanceMatrix.needsUpdate = true;
      const surge = age > .65 && age < 1.92, pulse = surge ? (age - .65) / 1.27 : (time * .72) % 1;
      ripple.scale.setScalar(surge ? .10 + pulse * .39 : .026 + pulse * .22);
      rippleMaterial.opacity = (1 - pulse) * (surge ? .38 : .18);
    },
  };
}

export function addGardenArtistry(scene, { track, colliders, surfaces, reducedMotion, onKnock, lightPool }) {
  const arch = surfaces?.archTextures || {};
  const woodTex = surfaces?.archPbr?.wood ?? (arch.wood ? { map: arch.wood, bumpMap: arch.wood, bumpScale: .018 } : {});
  const tileTex = surfaces?.archPbr?.tile ?? (arch.tile ? { map: arch.tile, bumpMap: arch.tile, bumpScale: .024 } : {});
  const stoneTex = surfaces?.archPbr?.plaster ?? (arch.plaster ? { bumpMap: arch.plaster, bumpScale: .022 } : {});
  const materials = {
    plaster: plasterMaterial(arch.plaster, surfaces?.archPbr?.plaster),
    stone: matte("#747d80", { ...stoneTex, roughness: .90, envMapIntensity: .28 }),
    stoneTint: stoneMaterial(),
    darkTile: matte("#3b4b53", { ...tileTex, roughness: .68, envMapIntensity: 1.05 }),
    tileTint: matte("#ffffff", { ...tileTex, vertexColors: true, roughness: .68, envMapIntensity: 1.05 }),
    wood: matte("#765a42", { ...woodTex, roughness: .74, envMapIntensity: .34 }),
    lacquer: matte("#463229", { ...woodTex, roughness: .64, envMapIntensity: .36 }),
    soffit: matte("#54463a", { ...woodTex, roughness: .78, envMapIntensity: .30 }),
    lanternPaper: matte("#d7ae72", { emissive: "#ffc178", emissiveIntensity: .32, envMapIntensity: .25 }),
    culm: matte("#557b46", { roughness: .72, envMapIntensity: .34 }),
    rings: matte("#869a5e", { roughness: .78, envMapIntensity: .30 }),
    leaves: matte("#ffffff", { vertexColors: true, side: T.DoubleSide, roughness: .82, envMapIntensity: .34 }),
  };
  const primitives = { box: new T.BoxGeometry(), cyl: new T.CylinderGeometry(.84, 1, 1, 9) };
  for (const resource of [...Object.values(materials), ...Object.values(primitives)]) track.add(resource);
  const firstArchitecture = scene.children.length;
  addGate(scene, materials, primitives.box, track, colliders);
  addForecourt(scene, materials, primitives.box, track, colliders);
  addCorridor(scene, materials, primitives, track, colliders);
  addJunctionPavilion(scene, materials, primitives, track, colliders);
  const fixedRoots = scene.children.slice(firstArchitecture);
  const terraceLantern = addWaterfallTerrace(scene, materials, primitives.box, track, colliders, lightPool);
  const firstStonework = scene.children.length;
  addCourtyardScreen(scene, materials, primitives.box, track, colliders);
  addSlabs(scene, materials.stoneTint, moonGate, gateRows, "Entry bluestone", track);
  addSlabs(scene, materials.stoneTint, moonGate, southFlankRows, "Screen wall south passage bluestone", track);
  addSlabs(scene, materials.stoneTint, tarotStand, nookRows, "Tarot garden bluestone", track);
  addScholarRocks(scene, materials.stoneTint, track, colliders);
  fixedRoots.push(...scene.children.slice(firstStonework));
  const bamboo = [
    addBamboo(scene, moonGate, -3.53, -1.06, 11, 4.28, 3321, materials, primitives, track),
    addBamboo(scene, moonGate, 3.67, -1.24, 13, 4.72, 1347, materials, primitives, track),
    addBamboo(scene, tarotStand, 2.55, -.99, 10, 3.56, 5633, materials, primitives, track),
    ...forecourtAnchors.map(([x, z], index) => addBamboo(scene, { x, z, yaw: 0 }, -.55,
      index === 0 ? -.69 : .65, 16, 5.35, 7101 + index * 139, materials, primitives, track)),
  ];
  const lights = lanterns.map((point, index) => addStoneLantern(scene, point, materials, primitives.box,
    track, colliders, (index === 0 ? moonGate : tarotStand).yaw + .14, lightPool));
  const rocker = addRocker(scene, materials, primitives, track, colliders);
  let staticBatches;
  function setStaticBatchEnabled(enabled) {
    if (enabled && !staticBatches) {
      staticBatches = [];
      const groups = new Map();
      for (const root of fixedRoots) {
        root.updateWorldMatrix(true, true);
        root.traverseVisible(mesh => {
          if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences) return;
          const { material, geometry } = mesh;
          if (!material.isMeshStandardMaterial || material.transparent || mesh.customDepthMaterial ||
              mesh.customDistanceMaterial || geometry.drawRange.start || geometry.drawRange.count !== Infinity ||
              mesh.matrixWorld.determinant() <= 0) return;
          const attributes = Object.entries(geometry.attributes).sort();
          if (attributes.some(([, value]) => value.isInterleavedBufferAttribute)) return;
          const format = attributes.map(([name, value]) =>
            [name, value.itemSize, value.normalized, value.array.constructor.name].join(","));
          const key = [material.id, geometry.index !== null, mesh.layers.mask, mesh.castShadow,
            mesh.receiveShadow, mesh.renderOrder, mesh.frustumCulled, ...mesh.matrixWorld.elements, ...format].join("/");
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          // Leave intersecting pieces in their original draw order and keep batches local.
          const box = geometry.boundingBox;
          if (!groups.has(key)) groups.set(key, []);
          const partitions = groups.get(key);
          let partition = partitions.find(({ bounds, meshes }) =>
            bounds.distanceToPoint(box.getCenter(new T.Vector3())) < 28 &&
            meshes.every(part => !part.geometry.boundingBox.intersectsBox(box)));
          if (!partition) partitions.push(partition = { bounds: box.clone(), meshes: [] });
          partition.bounds.union(box);
          partition.meshes.push(mesh);
        });
      }
      const inverse = scene.matrixWorld.clone().invert();
      for (const { meshes } of [...groups.values()].flat()) {
        if (meshes.length < 2) continue;
        const first = meshes[0], geometry = mergeGeometries(meshes.map(mesh => mesh.geometry));
        if (!geometry) continue;
        const batch = new T.Mesh(geometry, first.material);
        batch.name = "Static garden architecture batch";
        batch.layers.mask = first.layers.mask;
        batch.castShadow = first.castShadow;
        batch.receiveShadow = first.receiveShadow;
        batch.renderOrder = first.renderOrder;
        batch.frustumCulled = first.frustumCulled;
        batch.matrix.multiplyMatrices(inverse, first.matrixWorld);
        batch.matrixAutoUpdate = false;
        scene.add(batch);
        track.add(geometry);
        staticBatches.push({ batch, meshes });
      }
    }
    for (const { batch, meshes } of staticBatches ?? []) {
      batch.visible = enabled;
      for (const mesh of meshes) mesh.visible = !enabled;
    }
    return enabled ? staticBatches.reduce((total, { meshes }) => total + meshes.length - 1, 0) : 0;
  }
  let dark = false, nextPour = 13, pourAt = -Infinity, struck = true;
  const isLit = light => light.override ?? dark;
  function toggleLantern(light) {
    light.override = !isLit(light);
    return light.override;
  }
  function pour(time) {
    if (!struck) return false;
    const calm = reducedMotion.matches;
    pourAt = time - .17;
    nextPour = time + 13;
    struck = calm;
    if (calm) onKnock?.(rocker.x, rocker.z);
    return true;
  }
  return {
    lights, rocker, isLit, toggleLantern, pour,
    setStaticBatchEnabled,
    setLanternModel(source) {
      for (const light of lights) light.setModel(source);
    },
    stats: () => ({ lanterns: lights.map(isLit), pouring: !struck }),
    update(time, dt, mood, wind, x, z) {
      const calm = reducedMotion.matches;
      dark = mood === "dusk" || mood === "twilight";
      const target = dark ? 1 : .32;
      const paper = materials.lanternPaper;
      paper.emissiveIntensity = calm || dt === 0 ? target : T.MathUtils.damp(paper.emissiveIntensity, target, 5, dt);
      terraceLantern.amount = calm || dt === 0 ? target : T.MathUtils.damp(terraceLantern.amount, target, 5, dt);
      terraceLantern.setGlow(terraceLantern.amount);
      for (const light of lights) {
        const level = Number(isLit(light));
        light.amount = calm || dt === 0 ? level : T.MathUtils.damp(light.amount, level, 8, dt);
        light.setGlow(light.amount * (calm ? 1 : .977 + .023 * Math.sin(time * 2.71 + light.x)));
      }
      for (const { root, crown, phase } of bamboo) {
        if ((root.position.x - x) ** 2 + (root.position.z - z) ** 2 > 34 ** 2) continue;
        crown.rotation.z = calm ? 0 : wind * .018 * Math.sin(time * 1.18 + phase);
        crown.rotation.x = calm ? 0 : wind * .011 * Math.sin(time * 1.03 - phase);
      }
      if (calm) nextPour = time + 13;
      else if (time >= nextPour) {
        pourAt = time;
        struck = false;
        nextPour = time + 13;
      }
      const age = time - pourAt;
      if (!struck && (calm || age >= 1.43)) {
        struck = true;
        if (!calm) onKnock?.(rocker.x, rocker.z);
      }
      rocker.animate(time, age, calm, (rocker.x - x) ** 2 + (rocker.z - z) ** 2 < 31 ** 2);
    },
  };
}
