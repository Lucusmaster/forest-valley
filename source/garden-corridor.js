import * as T from "three";
import { clamp, riverHalfWidth, riverX, rng, southPaths, walkHeight } from "./terrain.js";
import { matte, part, sculpture, stroke, turned } from "./sculpt-kit.js";
import { mergeRigidParts } from "./static-meshes.js";
import { smoothRockVertexNormals } from "./pbr-surface-loader.js";

const trail = southPaths[0];
const portalZ = 43, bambooStart = 44, bambooEnd = 74;
const gorgeStart = 78.5, gorgeEnd = 86.2;
const portalPier = 1.74, portalRadius = .39;

function trailX(z) {
  const i = trail.findIndex(([, end]) => z <= end);
  if (i <= 0) return trail[i === 0 ? 0 : trail.length - 1][0];
  const [ax, az] = trail[i - 1], [bx, bz] = trail[i];
  return T.MathUtils.lerp(ax, bx, (z - az) / (bz - az));
}

function trailDistance(x, z) {
  let distance = Infinity;
  for (let i = 1; i < trail.length; i++) {
    const [ax, az] = trail[i - 1], [bx, bz] = trail[i];
    const dx = bx - ax, dz = bz - az;
    const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    distance = Math.min(distance, Math.hypot(x - ax - k * dx, z - az - k * dz));
  }
  return distance;
}

function frame(z) {
  const yaw = Math.atan2(trailX(z + .25) - trailX(z - .25), .5);
  return { x: trailX(z), yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
}

function atOffset(z, offset) {
  const { x, cos, sin } = frame(z);
  return [x + offset * cos, z - offset * sin];
}

// Same-z cross sections preserve the gorge's exact start and release planes.
function sectionX(z, offset) {
  return trailX(z) + offset / frame(z).cos;
}

export function corridorZone(x, z) {
  if (z >= 77.5 && z <= 86.8 && trailDistance(x, z) <= 2.2) return "gorge";
  if (z >= portalZ && z < 77.5 && trailDistance(x, z) <= 2.65) return "bamboo";
  return null;
}

export function corridorArtClearance(x, z, padding = 0) {
  const gate = frame(portalZ);
  const dx = x - gate.x, dz = z - portalZ;
  if (Math.abs(dx * gate.cos - dz * gate.sin) <= 2.28 + padding &&
      Math.abs(dx * gate.sin + dz * gate.cos) <= .68 + padding) return true;
  return (z >= 42 - padding && z <= 76 + padding && trailDistance(x, z) <= 1.13 + padding) ||
    (z >= 77.5 - padding && z <= 86.5 + padding && trailDistance(x, z) <= 1.34 + padding);
}

function finish(group, tracked) {
  mergeRigidParts(group, group.children.filter(object => object.isMesh), tracked);
  for (const object of group.children) {
    if (!object.isMesh) continue;
    tracked.add(object.geometry);
    tracked.add(object.material);
    if (object.isInstancedMesh) tracked.add(object);
  }
}

function solid(group, geometry, material, ...transform) {
  const mesh = part(group, geometry, material, ...transform);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function triangle(positions, colors, a, b, c, tint) {
  for (const p of [a, b, c]) {
    positions.push(...p);
    colors.push(tint.r, tint.g, tint.b);
  }
}

function coloredGeometry(positions, colors) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addPaving(group, material, random) {
  const positions = [], colors = [];
  const stone = new T.Color("#667579"), moss = new T.Color("#505b3e");
  for (const [start, end, halfWidth] of [[42, 76, 1.08], [77.5, 86.46, 1.14]]) {
    let z = start;
    while (z < end - .16) {
      const next = Math.min(end, z + .59 + random() * .33);
      const split = (random() - .5) * .54;
      for (const [left, right] of [[-halfWidth, split - .018], [split + .018, halfWidth]]) {
        const bevel = .07 + random() * .055;
        const a = z + .012, b = next - .017;
        const perimeter = [[left + bevel, a], [right - bevel, a], [right, a + bevel],
          [right, b - bevel], [right - bevel, b], [left + bevel, b], [left, b - bevel], [left, a + bevel]];
        const point = ([offset, row], lift = .025) => {
          const x = sectionX(row, offset);
          return [x, walkHeight(x, row) + lift, row];
        };
        const center = point([(left + right) / 2, (a + b) / 2]);
        const tint = stone.clone().multiplyScalar(.78 + random() * .45);
        for (let i = 0; i < perimeter.length; i++) {
          const j = (i + 1) % perimeter.length;
          const p = point(perimeter[i]), q = point(perimeter[j]);
          const edge = tint.clone().lerp(moss, random() ** 4 * (i % 3 === 0 ? .85 : .4));
          triangle(positions, colors, center, q, p, edge);
          const lowP = point(perimeter[i], -.046), lowQ = point(perimeter[j], -.046);
          edge.multiplyScalar(.72);
          triangle(positions, colors, p, q, lowQ, edge);
          triangle(positions, colors, p, lowQ, lowP, edge);
        }
      }
      z = next;
    }
  }
  const paving = part(group, coloredGeometry(positions, colors), material, 0, 0, 0);
  paving.receiveShadow = true;
}

function addPortal(group, block, palette, colliders) {
  const gate = new T.Group();
  gate.name = "Bamboo-path stone portal";
  const { x, yaw } = frame(portalZ);
  const y = walkHeight(x, portalZ);
  gate.position.set(x, y, portalZ);
  gate.rotation.y = yaw;
  group.add(gate);

  for (const side of [-1, 1]) {
    const [px, pz] = atOffset(portalZ, side * portalPier);
    const base = walkHeight(px, pz) - y;
    const u = side * portalPier;
    const stone = (h, w, height, depth, material = palette.stone) =>
      solid(gate, block, material, u, h, 0, w, height, depth);

    stone(base + .035, .78, .22, .66, palette.moss);
    stone(base + .205, .71, .16, .60);
    stone(base + .335, .60, .13, .54, palette.slate);
    stone((base + .39 + 2.62) / 2, .52, 2.62 - base - .39, .48);
    stone(2.58, .58, .11, .55, palette.slate);
    stone(2.71, .69, .16, .62);
    for (const face of [-1, 1]) {
      for (const edge of [-1, 1]) {
        solid(gate, block, palette.slate, u + edge * .187, 1.50, face * .241, .025, 1.70, .027);
      }
      for (const h of [.66, 2.35]) {
        solid(gate, block, palette.slate, u, h, face * .241, .39, .027, .027);
      }
    }
    colliders.push([px, pz, portalRadius]);
  }

  solid(gate, block, palette.slate, 0, 2.82, 0, 4.28, .16, .74);
  solid(gate, block, palette.stone, 0, 2.95, 0, 4.49, .105, .84);
  solid(gate, block, palette.slate, 0, 3.03, 0, 4.63, .09, .93);
  const roof = (u, depth) => 3.26 - .24 * depth + .17 * (Math.abs(u) / 2.42) ** 6 * depth;
  for (let i = 0; i <= 36; i++) {
    const u = (i - 18) * .132;
    for (const side of [-1, 1]) {
      const rib = stroke(gate, i % 4 === 0 ? palette.slate : palette.tile,
        [0, .22, .44, .63, .73].map(depth => [u, roof(u, depth), side * depth]), .073, 8, 8);
      rib.castShadow = rib.receiveShadow = true;
    }
  }
  for (const side of [-1, 1]) {
    stroke(gate, palette.slate, [-2.43, -2.04, -1.25, 0, 1.25, 2.04, 2.43]
      .map(u => [u, roof(u, .72), side * .72]), .048, 28, 8).castShadow = true;
  }
  solid(gate, block, palette.tile, 0, 3.31, 0, 4.79, .13, .19);
  for (const side of [-1, 1]) {
    stroke(gate, palette.tile,
      [[side * 2.12, 3.34, 0], [side * 2.34, 3.35, 0], [side * 2.49, 3.43, 0]], .066, 9, 8);
  }
  return gate;
}

function addFence(group, palette, random, colliders, mobile) {
  // Split-bamboo laths pass in front of alternate uprights, then behind the next.
  const count = 158, first = 45, last = 73;
  const posts = Array.from({ length: count + 1 }, (_, i) => {
    const z = T.MathUtils.lerp(first, last, i / count);
    const eastBank = riverX(z) - riverHalfWidth(z);
    const x = Math.min(sectionX(z, 1.58), eastBank - .32);
    return [x, walkHeight(x, z), z];
  });
  for (let i = 0; i < posts.length; i++) {
    const [x, y, z] = posts[i];
    const heavy = i % 9 === 0 || i === count;
    const r = heavy ? .040 : .014 + random() * .005;
    const height = (heavy ? .94 : .77) + random() * .09;
    stroke(group, heavy ? palette.binding : palette.reed,
      [[x, y - .11, z], [x + .025, y + height, z]], r, 1, heavy ? 7 : 5);
    if (colliders && (i % 2 === 0 || i === count)) colliders.push([x, z, .28]);
  }
  for (let row = 0; row < 12; row++) {
    for (let i = 0; i < count; i += 12) {
      const run = posts.slice(i, i + 13);
      const points = run.map(([x, y, z], j) => [
        x + ((row + i + j) % 2 ? .030 : -.030), y + .10 + row * .052, z,
      ]);
      stroke(group, row % 4 === 0 ? palette.binding : palette.reed, points, .017,
        (run.length - 1) * (mobile ? 2 : 4), mobile ? 4 : 5);
    }
  }
}

function leavesAlong(positions, colors, curve, levels, spread, count, random, mobile) {
  const green = new T.Color();
  const twig = new T.Color("#606e3c");
  const tau = Math.PI * 2;
  for (const height of levels) {
    const root = curve.getPoint(height);
    const phase = random() * tau;
    for (let i = 0; i < count; i++) {
      const a = phase + i * 2.39996;
      const branch = new T.Vector3(Math.cos(a), -.08 + random() * .38, Math.sin(a));
      const length = spread * (.48 + random() * .52);
      const branchTip = root.clone().addScaledVector(branch, length);
      const stem = root.clone().add(new T.Vector3(0, .012, 0));
      const stemSide = root.clone().add(new T.Vector3(-branch.z * .010, 0, branch.x * .010));
      triangle(positions, colors, root.toArray(), stem.toArray(), branchTip.toArray(), twig);
      triangle(positions, colors, root.toArray(), branchTip.toArray(), stemSide.toArray(), twig);
      for (let j = 0; j < 5; j++) {
        const base = root.clone().addScaledVector(branch, length * (.27 + j * .15));
        const fan = a + (j % 2 ? 1 : -1) * (.47 + random() * .64);
        const axis = new T.Vector3(Math.cos(fan), -.62 + random() * .78, Math.sin(fan));
        const cross = new T.Vector3(-axis.z, 0, axis.x);
        const blade = (.14 + random() * .28) * (spread > .64 ? 1.15 : 1);
        const tip = base.clone().addScaledVector(axis, blade);
        tip.y -= blade * .28;
        const mid = base.clone().addScaledVector(axis, blade * .43);
        const left = mid.clone().addScaledVector(cross, blade * .115);
        const right = mid.clone().addScaledVector(cross, -blade * .105);
        mid.y += blade * .09;
        green.setHSL(.252 + random() * .095, .38 + random() * .28, .19 + random() * .21);
        triangle(positions, colors, base.toArray(), mobile ? tip.toArray() : mid.toArray(), left.toArray(), green);
        if (!mobile) triangle(positions, colors, mid.toArray(), tip.toArray(), left.toArray(), green);
        green.multiplyScalar(.70);
        triangle(positions, colors, base.toArray(), right.toArray(), mobile ? tip.toArray() : mid.toArray(), green);
        if (!mobile) triangle(positions, colors, mid.toArray(), right.toArray(), tip.toArray(), green);
      }
    }
  }
}

function* addBamboo(group, palette, tracked, random, mobile) {
  const span = mobile ? 8 : 18, sides = mobile ? 5 : 7;
  const ring = new T.CylinderGeometry(1, 1, 1, sides);
  tracked.add(ring);
  const up = new T.Vector3(0, 1, 0);
  for (let patch = bambooStart; patch < bambooEnd; patch += 3) {
    const stand = new T.Group();
    stand.name = "Emerald bamboo vault";
    stand.position.set(trailX(patch + 1.5), walkHeight(trailX(patch + 1.5), patch + 1.5), patch + 1.5);
    group.add(stand);
    const positions = [], colors = [];
    const culm = (z, side, offset, height, reach, radius, screen) => {
      const x = sectionX(z, side * offset);
      const foot = new T.Vector3(x, walkHeight(x, z) - .13, z).sub(stand.position);
      const drift = (random() - .5) * .8;
      const curve = new T.CatmullRomCurve3([0, .29, .60, .82, 1].map(k => foot.clone().add(
        new T.Vector3(-side * reach * k ** 2.45, height * k, drift * k ** 1.4))));
      const geometry = new T.TubeGeometry(curve, span, radius, sides, false);
      const vertices = geometry.attributes.position;
      for (let row = 0; row <= span; row++) {
        const center = curve.getPointAt(row / span);
        const taper = 1 - .77 * (row / span) ** 1.2;
        for (let j = 0; j <= sides; j++) {
          const i = row * (sides + 1) + j;
          vertices.setXYZ(i, T.MathUtils.lerp(center.x, vertices.getX(i), taper),
            T.MathUtils.lerp(center.y, vertices.getY(i), taper), T.MathUtils.lerp(center.z, vertices.getZ(i), taper));
        }
      }
      geometry.computeVertexNormals();
      solid(stand, geometry, random() < .45 ? palette.culm : palette.culmLight, 0, 0, 0);
      for (let k = .12; k < .87; k += .115) {
        const p = curve.getPointAt(k), width = radius * (1 - .77 * k ** 1.2) * 1.13;
        const node = part(stand, ring, palette.node, p.x, p.y, p.z, width, .019, width);
        node.quaternion.setFromUnitVectors(up, curve.getTangentAt(k).normalize());
      }
      const levels = screen ? [.27, .43, .62, .79, .96] : [.35, .56, .71, .84, .98];
      leavesAlong(positions, colors, curve, levels, screen ? .59 : .89, screen ? 10 : 6, random, mobile);
    };
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const z = patch + (i + .15 + random() * .65) * (3 / 8);
        const outer = i % 2 === 0;
        const offset = outer ? 1.98 + random() * .22 : 1.61 + random() * .23;
        culm(z, side, offset, outer ? 5.05 + random() * 1.42 : 3.65 + random() * 1.35,
          offset * (.76 + random() * .49), .035 + random() * .027, false);
      }
    }
    // Loose foliage extends past the woven fence at both ends to mask oblique creek views.
    for (let i = 0; i < 19; i++) {
      const z = patch + (i + .4) * (3 / 19);
      culm(z, 1, 1.68 + (i % 4) * .19 + random() * .15,
        1.55 + random() * 1.16, .15 + random() * .32, .019 + random() * .013, true);
    }
    solid(stand, coloredGeometry(positions, colors), palette.leaf, 0, 0, 0);
    finish(stand, tracked);
    yield stand;
  }
}

function addLanterns(group, palette, registerLamp, tracked) {
  const warm = new T.Color("#ffd69b");
  for (const [z, side, scale, powered] of [[49.5, -1, .91, true], [56.5, 1, .81],
    [64.8, -1, 1, true], [72.4, 1, .87]]) {
    const [x, pz] = atOffset(z, side * 1.48);
    const y = walkHeight(x, pz);
    const root = new T.Group();
    root.name = "Mossy path lantern";
    root.position.set(x, y, pz);
    root.rotation.y = frame(z).yaw + .24;
    root.scale.setScalar(scale);
    group.add(root);
    const profile = (points, material, sides = 8) => solid(root,
      sculpture(turned(points, sides)), material, 0, 0, 0);
    profile([[0, -.13], [.28, -.13], [.30, .02], [.26, .10], [.17, .15], [.12, .19],
      [.10, .43], [.19, .49], [.23, .52], [.22, .57], [0, .57]], palette.stone);
    profile([[.265, .04], [.28, .06], [.256, .094], [.19, .114]], palette.moss);
    for (const a of [-.115, .115]) for (const b of [-.115, .115]) {
      solid(root, palette.block, palette.stone, a, .662, b, .040, .21, .040);
    }
    profile([[0, .745], [.19, .745], [.28, .76], [.325, .815], [.34, .856],
      [.27, .834], [.17, .865], [.09, .943], [.052, .959], [0, .99]], palette.slate);
    profile([[.084, .55], [.095, .58], [.095, .726], [.077, .765]], palette.glass);
    finish(root, tracked);
    if (powered) {
      registerLamp(group, `corridor:${z}`, [x - side * .30, y + scale * .69, pz], warm, 4, 3.6);
    }
  }
}

function addGorge(group, material, colliders, random) {
  const positions = [], colors = [];
  const limestone = new T.Color("#4d5b59"), seam = new T.Color("#353d37"), moss = new T.Color("#535f43");
  for (const side of [-1, 1]) {
    const rings = [];
    const sections = 29;
    for (let i = 0; i <= sections; i++) {
      const z = T.MathUtils.lerp(gorgeStart, gorgeEnd, i / sections);
      const wave = .5 + .5 * Math.sin(i * .83 + side * 1.86);
      const endFlare = i < 6 ? (1 - i / 6) ** 2 * .74 : 0;
      const width = 1.17 + .10 * wave + endFlare;
      const height = 4.25 + .67 * wave + random() * .29;
      const y = walkHeight(trailX(z), z);
      const crossSection = [
        [.21, -.36], [.08, .19], [.02, .66], [.085, 1.08], [-.055, 1.65], [.035, 2.12],
        [-.05, 2.71], [-.20, 3.16], [-.27, height * .83], [.12, height],
        [.61, height + .10], [1.37, height * .73], [1.92, height * .47], [2.16, -.38],
      ];
      rings.push(crossSection.map(([offset, lift], j) => {
        const crag = j === 0 || j === 13 ? 0 : (.080 * (random() - .48) + .07 * Math.sin(i * 1.76 + j * 1.29));
        const x = sectionX(z, side * (width + offset + crag * (j < 6 ? .62 : 2.5)));
        const jag = i === 0 || i === sections ? 0 : .17 * (random() - .5);
        return [x, y + lift + jag * 1.5, z + jag];
      }));
    }
    const face = (a, b, c, level) => {
      const tint = limestone.clone().lerp(seam, level === 3 || level === 6 ? .34 : .08)
        .lerp(moss, level < 3 || level === 8 ? random() ** 2 * .67 : .07)
        .multiplyScalar(.74 + random() * .43);
      if (side === 1) triangle(positions, colors, a, c, b, tint);
      else triangle(positions, colors, a, b, c, tint);
    };
    for (let i = 1; i < rings.length; i++) {
      const previous = rings[i - 1], current = rings[i];
      for (let j = 0; j < current.length; j++) {
        const k = (j + 1) % current.length;
        face(previous[j], previous[k], current[j], j);
        face(current[j], previous[k], current[k], j);
      }
    }
    for (const index of [0, sections]) {
      const ring = rings[index];
      const middle = ring.map(p => new T.Vector3(...p))
        .reduce((sum, vertex) => sum.add(vertex), new T.Vector3()).divideScalar(ring.length).toArray();
      for (let j = 0; j < ring.length; j++) {
        const next = ring[(j + 1) % ring.length];
        if (index === 0) face(middle, next, ring[j], j);
        else face(middle, ring[j], next, j);
      }
    }

    // Circles overlap outside the walking lane and stop at the rock's exit plane.
    const radius = .44;
    for (let z = gorgeStart + radius; z <= gorgeEnd - radius; z += .47) {
      let offset = 1.35 + radius;
      let x = sectionX(z, side * offset);
      while (trailDistance(x, z) < 1.35 + radius) {
        offset += .035;
        x = sectionX(z, side * offset);
      }
      colliders.push([x, z, radius]);
    }
  }
  solid(group, smoothRockVertexNormals(coloredGeometry(positions, colors), true), material, 0, 0, 0);
}

export function addGardenCorridor(scene, surfaces, materials, colliders, registerLamp, tracked, reducedMotion, mobile) {
  const root = new T.Group();
  root.name = "West-bank bamboo path and limestone gorge";
  scene.add(root);
  const palette = {
    stone: matte("#79848a", { vertexColors: true }),
    slate: matte("#485a5e", { vertexColors: true }),
    tile: matte("#5a717a", {
      roughness: .70,
      envMapIntensity: 1.05,
      ...(surfaces?.archPbr?.tile ?? (surfaces?.archTextures?.tile ? { map: surfaces.archTextures.tile, bumpMap: surfaces.archTextures.tile, bumpScale: .024 } : {})),
    }),
    moss: matte("#596449", { vertexColors: true }),
    ground: matte("#ffffff", { vertexColors: true }),
    cliff: surfaces.cliffMaterial,
    culm: matte("#3a683e", { roughness: .62 }),
    culmLight: matte("#618853", { roughness: .69 }),
    node: matte("#80985b"),
    leaf: matte("#ffffff", { side: T.DoubleSide, vertexColors: true, roughness: .83 }),
    reed: matte("#817c4e"),
    binding: matte("#514f33"),
    glass: matte("#b3a185", { emissive: "#ffd298", emissiveIntensity: .08 }),
  };
  const outline = new T.Shape().moveTo(-.45, -.45).lineTo(.45, -.45)
    .lineTo(.45, .45).lineTo(-.45, .45).closePath();
  const block = sculpture(new T.ExtrudeGeometry(outline, {
    depth: .90, bevelSize: .05, bevelThickness: .05, bevelSegments: 2, steps: 4,
  }).translate(0, 0, -.45));
  palette.block = block;
  for (const resource of Object.values(palette)) tracked.add(resource);

  const random = rng(807316);
  addPaving(root, palette.ground, random);
  finish(addPortal(root, block, palette, colliders), tracked);
  addFence(root, palette, random, colliders, mobile);
  finish(root, tracked);

  const bamboo = new T.Group(), gorge = new T.Group();
  root.add(bamboo, gorge);
  const stands = [], patches = addBamboo(bamboo, palette, tracked, random, mobile);
  let glow = .08;
  return {
    bambooSlices: Array.from({ length: Math.ceil((bambooEnd - bambooStart) / 3) },
      () => () => { stands.push(patches.next().value); }),
    mountGorge() {
      addLanterns(gorge, palette, registerLamp, tracked);
      addGorge(gorge, palette.cliff, colliders, random);
      finish(gorge, tracked);
    },
    update(t, dt, wind, sky) {
      const calm = reducedMotion.matches;
      const target = sky === "dusk" || sky === "twilight" ? 1.55 : .08;
      glow = calm || dt === 0 ? target : T.MathUtils.damp(glow, target, 5, dt);
      palette.glass.emissiveIntensity = glow * (calm ? 1 : .981 + .019 * Math.sin(t * 2.65));
      stands.forEach((stand, i) => {
        stand.rotation.z = calm ? 0 : wind * .010 * Math.sin(t * 1.21 + i * .69);
        stand.rotation.x = calm ? 0 : wind * .006 * Math.sin(t * .93 - i * .52);
      });
    },
  };
}
