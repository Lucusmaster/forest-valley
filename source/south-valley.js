import * as T from "three";
import { mergeRigidParts } from "./static-meshes.js";
import { addCreekMist } from "./creek-mist.js";
import { addWetland } from "./wetland.js";
import { addEcology } from "./ecology.js";
import { addLakeGrove } from "./vegetation.js";
import { addWoodlandDetails } from "./woodland-details.js";
import { ground, lakeBoardwalk, lakePavilion, moonLakeZ, riverHalfWidth, riverX, rng, waterLevel, worldEdge } from "./terrain.js";

const turn = Math.PI * 2;
const octagon = Array.from({ length: 8 }, (_, index) => {
  const angle = (index + .5) * turn / 8;
  return new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
});
const up = new T.Vector3(0, 1, 0);

function solid(parent, geometry, material, x, y, z, width = 1, height = 1, depth = 1, yaw = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.scale.set(width, height, depth);
  mesh.receiveShadow = true;
  mesh.castShadow = !material.emissive?.r;
  parent.add(mesh);
  return mesh;
}

function finishParts(group, tracked) {
  mergeRigidParts(group, group.children.filter(child => child.isMesh && !child.material.transparent), tracked);
  for (const child of group.children) if (child.isMesh) tracked.add(child.geometry);
}

function timberBetween(parent, geometry, material, start, end, width, depth = width) {
  const delta = end.clone().sub(start);
  const midpoint = start.clone().lerp(end, .5);
  const mesh = solid(parent, geometry, material, ...midpoint.toArray(), width, delta.length(), depth);
  mesh.quaternion.setFromUnitVectors(up, delta.normalize());
  return mesh;
}

function turned(profile, sides = 16) {
  return new T.LatheGeometry(profile.map(([radius, height]) => new T.Vector2(radius, height)), sides);
}

function curvedLine(parent, material, points, radius, steps, track) {
  const curve = new T.CatmullRomCurve3(points);
  return solid(parent, track(new T.TubeGeometry(curve, steps, radius, 6, false)), material, 0, 0, 0);
}

function roofPoint(tier, face, across, run, out = new T.Vector3()) {
  const { edge, crown, height, knee, rise, flare } = tier;
  const a = octagon[face], b = octagon[(face + 1) % 8];
  const radius = edge + (crown - edge) * run;
  const corner = Math.abs(across * 2 - 1);
  const oneMinusRun = 1 - run;
  out.set(
    (a.x + (b.x - a.x) * across) * radius,
    height + knee * run + rise * run * run + flare * oneMinusRun * oneMinusRun * oneMinusRun * corner * corner * corner * corner,
    (a.z + (b.z - a.z) * across) * radius,
  );
  return out;
}

function roofSurface(tier, tiled) {
  const positions = [], colors = [], indices = [];
  const rows = tier.rows, lanes = tier.lanes;
  const valley = new T.Color("#334650"), glaze = new T.Color("#3f5560");
  const color = new T.Color();
  const point = new T.Vector3();
  const patch = (face, u, v, columns, courses, tileBrightness) => {
    const offset = positions.length / 3;
    for (let j = 0; j <= courses; j++) {
      const t = j / courses;
      const overlap = tiled ? (1 - t) ** 5 : 0;
      for (let i = 0; i <= columns; i++) {
        const s = i / columns;
        roofPoint(tier, face, u(s), v(t), point);
        if (tiled) {
          const barrel = Math.sin(Math.PI * s) ** 4;
          point.y += .014 + .054 * barrel + .023 * overlap;
          color.copy(valley).lerp(glaze, .16 + .70 * barrel).multiplyScalar(tileBrightness);
          colors.push(color.r, color.g, color.b);
        }
        positions.push(point.x, point.y, point.z);
        if (i === columns || j === courses) continue;
        const a = offset + j * (columns + 1) + i;
        const b = a + columns + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  };
  for (let face = 0; face < 8; face++) {
    if (!tiled) {
      patch(face, s => s, t => t, 12, 10);
      continue;
    }
    for (let row = 0; row < rows; row++) {
      for (let lane = 0; lane < lanes; lane++) {
        const brightness = .90 + .18 * (.5 + .5 * Math.sin(face * 7.7 + row * 4.7 + lane * 2.3));
        patch(face, s => (lane + .027 + .946 * s) / lanes,
          t => (row + .006 + .988 * t) / rows, 4, 2, brightness);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  if (tiled) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function pavilionRoof(group, materials, track) {
  const { tile, ridge, lacquer, trim, gold, soffit } = materials;
  const tiers = [
    { edge: 3.24, crown: 1.01, height: 2.79, knee: .20, rise: .80, flare: .46, lanes: 16, rows: 12 },
    { edge: 1.61, crown: .075, height: 4.00, knee: .23, rise: .99, flare: .31, lanes: 10, rows: 9 },
  ];
  for (const tier of tiers) {
    solid(group, track(roofSurface(tier, false)), soffit, 0, -.019, 0);
    solid(group, track(roofSurface(tier, true)), tile, 0, 0, 0);
    const bead = track(new T.SphereGeometry(.035, 8, 6));
    for (let face = 0; face < 8; face++) {
      const sample = (across, offset) => Array.from({ length: 8 }, (_, i) =>
        roofPoint(tier, face, across, i / 7).add(new T.Vector3(0, offset, 0)));
      const fascia = Array.from({ length: 13 }, (_, i) =>
        roofPoint(tier, face, i / 12, 0).add(new T.Vector3(0, -.045, 0)));
      curvedLine(group, lacquer, fascia, .075, 22, track);
      curvedLine(group, trim, fascia.map(p => p.clone().add(new T.Vector3(0, -.05, 0))), .023, 22, track);
      for (const across of [.02, .16, .32, .5, .68, .84]) {
        curvedLine(group, trim, sample(across, -.092), across < .05 ? .061 : .035, 13, track);
      }
      const ridgePoints = sample(0, .081);
      const tip = ridgePoints[0];
      const direction = octagon[face];
      ridgePoints.unshift(tip.clone().addScaledVector(direction, .16).add(new T.Vector3(0, .16, 0)),
        tip.clone().addScaledVector(direction, .10).add(new T.Vector3(0, .057, 0)));
      curvedLine(group, ridge, ridgePoints, tier === tiers[0] ? .07 : .055, 24, track);
      const hook = ridgePoints[0];
      solid(group, bead, gold, hook.x, hook.y + .026, hook.z, .8, 1.15, .8);
    }
  }

  const lotus = track(turned([
    [0, 0], [.18, 0], [.20, .046], [.15, .09], [.115, .11], [.15, .17],
    [.104, .23], [.069, .27], [.081, .32], [.043, .39], [.027, .48], [0, .63],
  ]));
  solid(group, lotus, gold, 0, 5.19, 0);
  const petal = track(new T.SphereGeometry(1, 10, 7));
  for (const direction of octagon) {
    const mesh = solid(group, petal, gold, direction.x * .119, 5.36, direction.z * .119, .046, .095, .039);
    mesh.quaternion.setFromUnitVectors(up, new T.Vector3(direction.x * .75, 1, direction.z * .75).normalize());
  }
  return tiers[0];
}

function palaceLanterns(group, box, materials, amberGlass, track) {
  const { trim, gold } = materials;
  const crown = track(turned([[0, .05], [.063, .05], [.075, .004], [.152, -.034],
    [.181, -.064], [.175, -.084], [.124, -.098], [0, -.098]].reverse(), 8));
  const glass = track(turned([[0, -.405], [.113, -.405], [.151, -.365], [.156, -.177],
    [.149, -.132], [.115, -.089], [0, -.089]], 8));
  const cup = track(turned([[0, -.48], [.032, -.48], [.042, -.447], [.118, -.424],
    [.161, -.405], [.159, -.384], [0, -.384]], 8));
  const drop = track(turned([[0, -.586], [.018, -.579], [.037, -.541], [.018, -.497], [0, -.48]], 10));
  return (x, y, z, scale) => {
    const set = (geometry, material) => solid(group, geometry, material, x, y, z, scale, scale, scale);
    const point = (a, r, h) => new T.Vector3(x + Math.sin(a) * r * scale, y + h * scale, z + Math.cos(a) * r * scale);
    const bar = (a, b, thickness, material) => timberBetween(group, box, material, a, b, thickness * scale);
    set(crown, trim);
    set(glass, amberGlass);
    set(cup, trim);
    set(drop, gold);
    for (let i = 0; i < 8; i++) {
      const a = i * turn / 8, b = (i + 1) * turn / 8, mid = (a + b) / 2;
      const head = point(a, .156, -.132), foot = point(a, .156, -.387);
      const nextHead = point(b, .156, -.132), nextFoot = point(b, .156, -.387);
      bar(head, foot, .018, trim);
      bar(head, nextHead, .012, gold);
      bar(foot, nextFoot, .012, gold);
      const tip = point(mid, .148, -.212), lowerTip = point(mid, .148, -.320);
      bar(head, tip, .008, gold);
      bar(nextHead, tip, .008, gold);
      bar(foot, lowerTip, .008, gold);
      bar(nextFoot, lowerTip, .008, gold);
    }
  };
}

function addPavilionBody(group, box, materials, colliders, track) {
  const { baseStone, stone, lacquer, trim, gold, jade } = materials;
  const { x, y, z } = lakePavilion;
  const column = track(new T.CylinderGeometry(.91, 1, 1, 8, 1, false, Math.PI / 8));
  const plinth = track(turned([[0, -.025], [.24, -.025], [.252, .026], [.224, .061],
    [.212, .078], [.218, .114], [.206, .12], [.18, .133], [.195, .167],
    [.184, .21], [.15, .238], [.147, .268], [.169, .29], [.169, .322], [0, .322]], 24));
  const collar = track(turned([[0, 0], [.146, 0], [.156, .016], [.146, .045], [0, .045]], 16));
  const rail = (a, b, material, width, depth) => timberBetween(group, box, material, a, b, width, depth);
  for (let i = 0; i < 8; i++) {
    const direction = octagon[i], nextDirection = octagon[(i + 1) % 8];
    const post = direction.clone().multiplyScalar(2.24);
    const under = Math.min(-1.25, ground(x + post.x, z + post.z) - y);
    solid(group, column, baseStone, post.x, (under - .1) / 2, post.z, .16, -.1 - under, .16);
    solid(group, plinth, stone, post.x, 0, post.z);
    solid(group, column, lacquer, post.x, 1.49, post.z, .124, 2.36, .124, i * turn / 8);
    solid(group, collar, trim, post.x, .33, post.z);
    solid(group, collar, gold, post.x, 2.35, post.z, .92, .46, .92);
    solid(group, box, trim, post.x, 2.49, post.z, .30, .14, .30, i * turn / 8);
    colliders?.push([x + post.x, z + post.z, .24]);

    const betweenPosts = (across, level, radius = 2.24) => {
      const point = direction.clone().lerp(nextDirection, across).multiplyScalar(radius);
      point.y = level;
      return point;
    };
    rail(betweenPosts(0, 2.56), betweenPosts(1, 2.56), lacquer, .15, .19);
    rail(betweenPosts(0, 2.46), betweenPosts(1, 2.46), gold, .022, .027);
    rail(betweenPosts(.12, 2.38), betweenPosts(.88, 2.38), trim, .058, .075);
    rail(betweenPosts(0, 3.89, 1.01), betweenPosts(1, 3.89, 1.01), trim, .092, .12);
    rail(betweenPosts(0, 3.97, 1.01), betweenPosts(1, 3.97, 1.01), gold, .018);
    const drumPanel = betweenPosts(.5, 3.82, .985);
    solid(group, box, lacquer, ...drumPanel.toArray(), .76, .24, .06, (i + 1) * turn / 8);
    for (const across of [.28, .5, .72]) {
      const inset = betweenPosts(across, 3.84, 1.03);
      solid(group, box, trim, ...inset.toArray(), .035, .15, .038, (i + 1) * turn / 8);
    }
    const bracketAxis = [
      direction,
      nextDirection.clone().sub(direction).normalize(),
      octagon[(i + 7) % 8].clone().sub(direction).normalize(),
    ];
    for (const axis of bracketAxis) {
      for (const [level, reach, width] of [[2.40, .23, .10], [2.55, .37, .115], [2.69, .53, .126]]) {
        const start = post.clone().addScaledVector(axis, -.12).setY(level + .03);
        const shoulder = post.clone().addScaledVector(axis, reach * .58).setY(level);
        const end = post.clone().addScaledVector(axis, reach).setY(level + .105);
        curvedLine(group, trim, [start, shoulder, end], width / 2, 10, track);
        solid(group, box, lacquer, end.x, end.y + .024, end.z, .12, .083, .12, i * turn / 8);
        solid(group, box, gold, end.x, end.y + .068, end.z, .079, .012, .079, i * turn / 8);
      }
    }

    // Skip the facets whose normals face the east and west approaches.
    if (i === 1 || i === 5) continue;
    for (const across of [.25, .5, .75]) {
      const guard = betweenPosts(across, 0, 2.22);
      colliders?.push([x + guard.x, z + guard.z, .28]);
    }
    const seat = betweenPosts(.5, .45, 2.08);
    solid(group, box, lacquer, ...seat.toArray(), 1.50, .105, .35, (i + 1) * turn / 8);
    for (const across of [.18, .82]) {
      const foot = betweenPosts(across, .08, 2.09);
      rail(foot, betweenPosts(across, .43, 2.09), trim, .12);
    }
    const crest = Array.from({ length: 9 }, (_, index) => {
      const u = index / 8, arch = Math.sin(Math.PI * u);
      return betweenPosts(.03 + .94 * u, .83 + .075 * arch, 2.28 + .13 * arch);
    });
    curvedLine(group, lacquer, crest, .048, 16, track);
    curvedLine(group, gold, crest.map(p => p.clone().add(new T.Vector3(0, .034, 0))), .012, 16, track);
    rail(betweenPosts(.06, .54, 2.18), betweenPosts(.94, .54, 2.18), trim, .050);
    for (let bay = 0; bay < 4; bay++) {
      const left = .08 + bay * .21, middle = left + .105, right = left + .21;
      const base = betweenPosts(middle, .55, 2.18), peak = betweenPosts(middle, .84, 2.39);
      const shortSides = [betweenPosts(left, .691, 2.285), betweenPosts(right, .691, 2.285)];
      for (const corner of shortSides) {
        rail(base, corner, lacquer, .027);
        rail(corner, peak, lacquer, .027);
      }
      rail(betweenPosts(left, .55, 2.18), betweenPosts(left, .84, 2.32), trim, .029);
    }
    rail(betweenPosts(.92, .55, 2.18), betweenPosts(.92, .83, 2.32), trim, .029);
  }

  const tableX = -.14, tableZ = 1.10;
  const table = track(turned([[0, 0], [.23, 0], [.24, .04], [.18, .08], [.115, .13],
    [.105, .24], [.145, .31], [.188, .35], [.247, .37], [0, .37]], 20));
  const top = track(turned([[0, 0], [.34, 0], [.396, .021], [.42, .055], [.41, .09],
    [.375, .106], [0, .106]], 24));
  solid(group, table, stone, tableX, 0, tableZ);
  solid(group, top, trim, tableX, .34, tableZ);
  colliders?.push([x + tableX, z + tableZ, .41]);
  const pot = track(turned([[0, 0], [.057, 0], [.082, .026], [.092, .065], [.082, .105],
    [.055, .124], [.056, .132], [.023, .14], [.019, .158], [0, .165]], 16));
  solid(group, pot, jade, tableX, .447, tableZ - .06);
  const teaPoint = (dx, dy) => new T.Vector3(tableX + dx, .447 + dy, tableZ - .06);
  curvedLine(group, jade, [teaPoint(.069, .05), teaPoint(.115, .062), teaPoint(.158, .116)], .021, 12, track);
  curvedLine(group, jade, [teaPoint(-.069, .098), teaPoint(-.128, .115), teaPoint(-.136, .052), teaPoint(-.075, .041)], .009, 14, track);
  const cup = track(turned([[0, 0], [.033, 0], [.042, .018], [.051, .049], [.046, .049],
    [.034, .021], [0, .016]], 14));
  const tea = track(new T.CylinderGeometry(.041, .041, .004, 14));
  const teaTint = track(new T.MeshStandardMaterial({ color: "#785337", roughness: .23 }));
  for (const [dx, dz] of [[-.15, .119], [.135, .145]]) {
    solid(group, cup, jade, tableX + dx, .447, tableZ + dz);
    solid(group, tea, teaTint, tableX + dx, .484, tableZ + dz);
  }
  return teaPoint(.158, .129);
}

function addPavilionRoofAndLanterns(group, box, materials, amberGlass, track) {
  const { trim, gold } = materials;
  const rail = (a, b, material, width, depth) => timberBetween(group, box, material, a, b, width, depth);
  const lowerTier = pavilionRoof(group, materials, track);
  const hang = palaceLanterns(group, box, materials, amberGlass, track);
  const chain = (x, z, hookY, lanternY) => {
    solid(group, box, gold, x, (hookY + lanternY) / 2, z, .02, hookY - lanternY, .02);
  };
  for (let corner = 0; corner < 8; corner++) {
    const tip = roofPoint(lowerTier, corner, 0, .08);
    chain(tip.x, tip.z, tip.y - .09, tip.y - .29);
    hang(tip.x, tip.y - .29, tip.z, .86);
  }
  const ceilingRosette = track(turned([[0, 0], [.13, 0], [.18, .044], [.27, .064],
    [.32, .126], [.29, .15], [0, .15]], 16));
  solid(group, ceilingRosette, trim, 0, 3.44, 0);
  for (const direction of octagon) {
    rail(direction.clone().multiplyScalar(.91).setY(3.68), direction.clone().multiplyScalar(.16).setY(3.53), trim, .083);
  }
  chain(0, 0, 3.46, 2.96);
  hang(0, 2.96, 0, 1.32);
}

function addTeaSteam(group, origin, track) {
  const size = 32, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(2 * (x + .5) / size - 1, 2 * (y + .5) / size - 1);
      const index = 4 * (y * size + x);
      pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r ** 2) ** 3)], index);
    }
  }
  const map = track(new T.DataTexture(pixels, size, size));
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const puffs = Array.from({ length: 7 }, () => {
    const material = track(new T.SpriteMaterial({
      color: "#fff4e4", map, transparent: true, opacity: 0, depthWrite: false,
    }));
    const puff = new T.Sprite(material);
    puff.name = "Celadon tea steam";
    puff.position.copy(origin);
    puff.scale.set(.05, .075, 1);
    group.add(puff);
    return puff;
  });
  return (time, calm) => {
    for (let i = 0; i < puffs.length; i++) {
      const puff = puffs[i];
      puff.visible = !calm;
      if (calm) continue;
      const age = (time * .39 + i / puffs.length) % 1;
      puff.position.set(origin.x + age * (.09 + .046 * Math.sin(age * 7 + i)),
        origin.y + .43 * age, origin.z + .066 * age * Math.sin(age * 5 + i));
      puff.scale.set(.05 + .19 * age, .075 + .15 * age, 1);
      puff.material.opacity = .24 * Math.sin(Math.PI * age);
    }
  };
}

function addLandingLantern(group, box, materials, amberGlass, x, z, track) {
  const { stone, baseStone, ridge, trim, gold } = materials;
  const y = ground(x, z) - .025;
  const carving = (material, profile, sides) =>
    solid(group, track(turned(profile, sides)), material, x, y, z);
  carving(stone, [[0, 0], [.32, 0], [.33, .06], [.28, .11], [.22, .13], [.23, .185],
    [.15, .235], [.114, .33], [.105, .66], [.14, .75], [.23, .79], [.255, .86], [0, .86]], 16);
  carving(baseStone, [[0, .81], [.24, .81], [.28, .841], [.275, .878], [.236, .914], [0, .914]], 8);
  carving(amberGlass, [[0, .90], [.138, .90], [.157, .936], [.157, 1.18], [.133, 1.219], [0, 1.219]], 8);
  carving(ridge, [[0, 1.205], [.20, 1.205], [.26, 1.218], [.32, 1.263], [.329, 1.304],
    [.28, 1.284], [.205, 1.31], [.139, 1.369], [.083, 1.431], [.052, 1.463], [0, 1.463]], 8);
  carving(stone, [[0, 1.45], [.082, 1.45], [.088, 1.492], [.055, 1.516],
    [.06, 1.553], [.03, 1.584], [0, 1.622]], 10);
  for (let i = 0; i < 8; i++) {
    const a = i * turn / 8;
    const point = (angle, r, h) => new T.Vector3(x + Math.sin(angle) * r, y + h, z + Math.cos(angle) * r);
    timberBetween(group, box, trim, point(a, .206, .897), point(a, .194, 1.226), .044);
    timberBetween(group, box, gold, point(a, .197, .969), point(a + turn / 16, .187, 1.039), .010);
    timberBetween(group, box, gold, point(a + turn / 8, .197, .969), point(a + turn / 16, .187, 1.039), .010);
  }
}

function bambooBlade() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, 0,
    -.74, .28, .08, 0, .30, .18, .74, .28, -.02,
    -.59, .67, .06, 0, .66, .24, .54, .67, .03,
    0, 1, -.24,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 4, 7, 5, 5, 7, 6]);
  geometry.computeVertexNormals();
  return geometry;
}

function addLandingBamboo(parent, x, z, height, count, seed, materials, track, tracked) {
  const random = rng(seed);
  const { cane, node, leaves } = materials;
  const group = new T.Group();
  group.name = "Moon Lake bamboo";
  group.position.set(x, ground(x, z), z);
  parent.add(group);
  const joint = track(new T.CylinderGeometry(1, 1, 1, 10));
  const blade = track(bambooBlade());
  for (let i = 0; i < count; i++) {
    const a = i * 2.399, spread = .62 * Math.sqrt(i / count);
    const dx = Math.cos(a) * spread, dz = Math.sin(a) * spread;
    const base = new T.Vector3(dx, ground(x + dx, z + dz) - group.position.y - .055, dz);
    const tall = height * (.64 + random() * .41);
    const bend = .29 + random() * .46;
    const stem = t => base.clone().add(new T.Vector3(Math.cos(a) * bend * t ** 2, tall * t, Math.sin(a) * bend * t ** 2));
    const radius = .027 + random() * .018;
    curvedLine(group, cane, [0, .25, .5, .75, 1].map(stem), radius * .87, 15, track);
    for (let n = 1; n < 10; n++) {
      const t = n / 10;
      const center = stem(t);
      const ring = solid(group, joint, node, ...center.toArray(), radius, .020, radius);
      ring.quaternion.setFromUnitVectors(up, stem(t + .031).sub(center).normalize());
      if (n < 4 || (n % 2 === 0 && i % 2 === 0)) continue;
      const heading = a + n * 2.21;
      const reach = (.38 + random() * .39) * (1.24 - t * .43);
      const branch = new T.Vector3(Math.cos(heading) * reach, .14 + random() * .13, Math.sin(heading) * reach);
      const bend = center.clone().addScaledVector(branch, .47).add(new T.Vector3(0, .075, 0));
      const tip = center.clone().add(branch);
      curvedLine(group, cane, [center, bend, tip], .008, 7, track);
      for (let l = 0; l < 9; l++) {
        const along = .14 + l * .104;
        const origin = center.clone().lerp(tip, along).add(new T.Vector3(0, .075 * Math.sin(Math.PI * along), 0));
        const bearing = heading + (l % 2 ? -1 : 1) * (1.17 - along * .61);
        const axis = new T.Vector3(Math.cos(bearing), .31 - random() * .87, Math.sin(bearing));
        const length = .19 + random() * .18;
        const leaf = solid(group, blade, leaves[l % leaves.length], ...origin.toArray(), length * .18, length, length * .26);
        leaf.quaternion.setFromUnitVectors(up, axis.normalize());
        leaf.rotateY(.28 + (l % 2 ? -.7 : 0));
      }
    }
  }
  finishParts(group, tracked);
  return { group, phase: random() * turn };
}

function addMoonWatchingPagoda(shore, box, materials, amberGlass, registerLamp, track, tracked) {
  const x = 26.5, z = 101;
  const group = new T.Group();
  group.name = "Five-Story Moon-Watching Stone Pagoda";
  group.position.set(x, ground(x, z), z);
  shore.add(group);

  const { baseStone, stone, pagodaEaves, mossStone } = materials;
  const rock = track(new T.DodecahedronGeometry(1, 0));
  solid(group, rock, baseStone, -.16, -.075, -.04, 1.72, .52, 1.49, .17);
  solid(group, rock, mossStone, -.98, -.03, .46, .71, .25, .69, .42);
  solid(group, rock, mossStone, .94, .015, -.61, .59, .20, .68, -.61);
  solid(group, rock, mossStone, -.38, .13, -.98, .71, .15, .34, .24);
  const octant = track(new T.CylinderGeometry(1, 1, 1, 8, 1, false, turn / 16));
  const stoneRing = (radius, y, h, material) => solid(group, octant, material, 0, y, 0, radius, h, radius);
  stoneRing(1.10, .26, .24, baseStone);
  stoneRing(1.03, .40, .087, stone);
  stoneRing(.91, .48, .094, baseStone);

  const arch = new T.Shape();
  arch.moveTo(-.5, 0);
  arch.lineTo(.5, 0);
  arch.lineTo(.5, .57);
  arch.quadraticCurveTo(.46, .82, 0, 1);
  arch.quadraticCurveTo(-.46, .82, -.5, .57);
  arch.closePath();
  const archGeometry = track(new T.ExtrudeGeometry(arch, { depth: .06, bevelEnabled: false, curveSegments: 6 }));
  const darkStone = materials.recessStone;
  for (let floor = 0; floor < 5; floor++) {
    const size = 1 - .112 * floor;
    const base = .51 + floor * 1.05;
    const eave = { edge: 1.30 * size, crown: (floor === 4 ? .16 : .64) * size,
      height: base + .67, knee: .096, rise: .23, flare: .154 * size };
    stoneRing(.76 * size, base + .325, .65, baseStone);
    stoneRing(.82 * size, base + .06, .12, stone);
    stoneRing(.86 * size, base + .55, .09, stone);
    stoneRing(.91 * size, base + .62, .07, pagodaEaves);
    solid(group, track(roofSurface(eave, false)), pagodaEaves, 0, 0, 0);
    for (let face = 0; face < 8; face++) {
      const yaw = (face + 1) * turn / 8;
      const direction = octagon[face];
      const normal = direction.clone().lerp(octagon[(face + 1) % 8], .5).normalize();
      const point = (radius, y) => [normal.x * radius * size, y, normal.z * radius * size];
      solid(group, archGeometry, stone, ...point(.715, base + .105), .32 * size, .42, .38, yaw);
      solid(group, archGeometry, darkStone, ...point(.744, base + .132), .235 * size, .345, .23, yaw);
      solid(group, archGeometry, amberGlass, ...point(.762, base + .184), .108 * size, .209, .08, yaw);
      solid(group, box, darkStone, ...point(.769, base + .274), .11 * size, .016, .017, yaw);
      solid(group, box, stone, direction.x * .75 * size, base + .325, direction.z * .75 * size,
        .115 * size, .43, .10 * size, yaw - turn / 16);
      const lip = Array.from({ length: 9 }, (_, i) => roofPoint(eave, face, i / 8, 0));
      curvedLine(group, baseStone, lip, .037 * size, 12, track);
      const ridge = [0, .2, .48, .75, 1].map(run => roofPoint(eave, face, 0, run));
      curvedLine(group, stone, ridge, .029 * size, 10, track);
    }
  }
  const finial = track(turned([[0, 0], [.15, 0], [.16, .045], [.119, .08], [.095, .16],
    [.109, .195], [.070, .234], [.073, .302], [.044, .348], [.032, .416], [0, .50]], 12));
  solid(group, finial, stone, 0, 5.706, 0);
  finishParts(group, tracked);

  registerLamp(group, "moon-pagoda", [-.96, 1.06, -.20], "#ffba72", 5.2, 8);
  const bounds = new T.Box3().setFromObject(group).expandByScalar(.35);
  return { group, bamboo: [], bounds };
}

function addMoonPagodaBamboo(shore, pagoda, materials, track, tracked) {
  const clusters = [[24.85, 100.42, 3.55, 9, 1103], [27.25, 98.92, 4.13, 10, 913],
    [27.84, 102.58, 4.65, 11, 761]].map(([bx, bz, height, count, seed]) =>
    addLandingBamboo(shore, bx, bz, height, count, seed, materials, track, tracked));
  pagoda.bamboo.push(...clusters);
  for (const cluster of clusters) pagoda.bounds.expandByObject(cluster.group);
  pagoda.bounds.expandByScalar(.35);
  return pagoda.bounds;
}

function addLampRipples(group, lampScale, track) {
  const time = { value: 0 };
  const material = track(new T.ShaderMaterial({
    uniforms: { uTime: time, uLampScale: lampScale },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uLampScale;
      varying vec2 vLocal;
      void main() {
        vec2 p = vLocal;
        float wave = sin(p.y * 27.0 + p.x * 1.8 - uTime * 1.9 + sin(p.x * 4.2 + uTime * 0.64));
        float ripple = smoothstep(0.52, 0.98, wave);
        float breaks = 0.17 + 0.83 * smoothstep(0.18, 0.94, sin(p.x * 13.0 + p.y * 8.0 + uTime));
        vec2 delta = p - vec2(2.63, 0.68);
        float spread = max(0.0, 1.0 - length(delta * vec2(0.91, 0.55)));
        float envelope = (1.0 - smoothstep(2.65, 3.65, abs(p.x))) *
          (1.0 - smoothstep(1.9, 3.0, abs(p.y)));
        float alpha = (0.016 + 0.34 * ripple * breaks) * spread * spread * envelope * uLampScale;
        gl_FragColor = vec4(1.0, 0.49, 0.14, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const ripple = solid(group, track(new T.PlaneGeometry(7.4, 6)), material, 0, waterLevel - lakePavilion.y + .014, 0);
  ripple.rotation.x = -Math.PI / 2;
  ripple.castShadow = ripple.receiveShadow = false;
  ripple.renderOrder = 4;
  return time;
}

export function addSouthValley(scene, { tracked, surfaces, amberGlass, mobile, atmosphere, loadModels, colliders, registerLamp, detailFxGroup }) {
  const lake = new T.Group(), shore = new T.Group(), crossing = new T.Group();
  lake.name = "moon-lake-life";
  shore.name = "south-valley-shore";
  crossing.name = "moon-lake-boardwalk";
  scene.add(lake, shore, crossing);
  const keep = resource => (tracked.add(resource), resource);
  const surface = (color, roughness, options) => keep(new T.MeshStandardMaterial({ color, roughness, ...options }));
  const arch = surfaces?.archTextures || {};
  const woodTex = surfaces?.archPbr?.wood ?? (arch.wood ? { map: arch.wood, bumpMap: arch.wood, bumpScale: .02 } : {});
  const tileTex = surfaces?.archPbr?.tile ?? (arch.tile ? { map: arch.tile, bumpMap: arch.tile, bumpScale: .024 } : {});
  const stoneTex = surfaces?.archPbr?.plaster ?? (arch.plaster ? { bumpMap: arch.plaster, bumpScale: .022 } : {});
  const materials = {
    baseStone: surface("#4b575a", .90, { ...stoneTex, envMapIntensity: .28 }),
    stone: surface("#717f83", .86, { ...stoneTex, envMapIntensity: .30 }),
    lacquer: surface("#7f3f33", .62, { ...woodTex, metalness: 0, envMapIntensity: .38 }),
    soffit: surface("#59372d", .76, { ...woodTex, side: T.DoubleSide, envMapIntensity: .30 }),
    trim: surface("#4c2d29", .68, { ...woodTex, envMapIntensity: .34 }),
    tile: surface("#ffffff", .66, { ...tileTex, vertexColors: true, metalness: .02, envMapIntensity: 1.05 }),
    ridge: surface("#3b4b53", .68, { ...tileTex, envMapIntensity: 1.05 }),
    gold: surface("#b58a4e", .46, { metalness: .48, envMapIntensity: .65 }),
    jade: surface("#7da896", .44, { envMapIntensity: .48 }),
    pagodaEaves: surface("#4d5c65", .84, { ...tileTex, side: T.DoubleSide, envMapIntensity: 1.05 }),
    recessStone: surface("#313a3a", .95, { ...stoneTex, envMapIntensity: .22 }),
    mossStone: surfaces.lakeStoneMaterial,
    cane: surface("#447548", .72, { envMapIntensity: .34 }),
    node: surface("#789453", .78, { envMapIntensity: .32 }),
    leaves: ["#245843", "#34734f", "#53844e"].map(color => surface(color, .78, { side: T.DoubleSide, envMapIntensity: .34 })),
  };
  const box = keep(new T.BoxGeometry(1, 1, 1));
  const deckSegments = 96;
  const disk = keep(new T.CylinderGeometry(1, 1, 1, deckSegments));
  const lampCap = keep(new T.ConeGeometry(.145, .13, 4));
  const post = surfaces.barkMaterial, wood = surfaces.woodMaterial;
  const iron = surface("#443b32", .75);
  const beam = (...args) => solid(crossing, box, ...args);
  const { points, width } = lakeBoardwalk;
  const pavilion = lakePavilion;
  const deckApothem = pavilion.radius * Math.cos(Math.PI / deckSegments);
  const halfPlank = (width + .045) / 2;
  for (let index = 1; index < points.length; index++) {
    const [ax, az, y] = points[index - 1], [bx, bz] = points[index];
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz), count = Math.ceil(length / .27);
    const plankDepth = length / count - .015;
    for (let plank = 0; plank < count; plank++) {
      const fraction = (plank + .5) / count;
      const x = ax + fraction * dx, z = az + fraction * dz;
      const distance = Math.hypot(x - pavilion.x, z - pavilion.z);
      const reach = Math.hypot(halfPlank, plankDepth / 2);
      if (distance + reach < deckApothem) continue;
      // Keep the planks that straddle the disk, with a small underlap to avoid coplanar faces.
      const meetingDeck = distance < pavilion.radius + reach;
      beam(wood, x, y - .075 - (meetingDeck ? .003 : 0), z, width + .045, .15,
        meetingDeck ? length / count + .008 : plankDepth, yaw);
    }
    if (index < 5 || index >= 8) for (const side of [-1, 1]) {
      const offset = side * width * .49;
      const railX = Math.cos(yaw) * offset, railZ = -Math.sin(yaw) * offset;
      beam(post, (ax+bx)/2 + railX, y + .61, (az+bz)/2 + railZ, .075, .08, length, yaw);
      const guardOffset = side * (width * .49 + .06);
      const guardX = Math.cos(yaw) * guardOffset, guardZ = -Math.sin(yaw) * guardOffset;
      const guardSteps = Math.max(1, Math.ceil(length / .42));
      for (let step = 0; step <= guardSteps; step++) {
        const fraction = step / guardSteps;
        colliders?.push([ax + fraction * dx + guardX, az + fraction * dz + guardZ, .24]);
      }
      for (let support = 0, supports = Math.ceil(length / 1.5); support <= supports; support++) {
        const fraction = support / supports, x = ax + fraction * dx + railX, z = az + fraction * dz + railZ;
        const under = Math.min(y - .22, ground(x,z));
        beam(post, x, (under+y+.67)/2, z, .106, y+.67-under, .106, yaw);
        if (index % 3 === 1 && side === -1 && support === Math.floor(supports/2)) {
          beam(iron, x, y+.91, z, .044, .46, .044);
          beam(amberGlass, x, y+.96, z, .16, .23, .16, yaw);
          solid(crossing, lampCap, materials.ridge, x, y+1.13, z, 1, 1, 1, yaw);
        }
      }
    }
  }
  const { x, y, z, radius } = pavilion;
  const pavilionGroup = new T.Group();
  pavilionGroup.name = "Moon Lake flying-eaves pavilion";
  pavilionGroup.position.set(x, y, z);
  crossing.add(pavilionGroup);
  const lampScale = atmosphere.uniforms.uLampScale ?? { value: 0 };
  const [[westX, westZ], [eastX, eastZ]] = [points[0], points[points.length - 1]];
  const bamboo = [];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let teaOrigin = new T.Vector3(.018, .576, 1.04);
  let pavilionBodyMounted = false, pavilionRoofMounted = false, landingMounted = false;
  let groveMounted = false, pagodaMounted = false, pagodaDetailsMounted = false;
  let wetland, mist, life, pagoda, teaFx, updateTeaSteam, rippleTime;
  let useShoreBatches = false, lakeGrove;
  detailFxGroup.add(lake);
  const bounds = [[lake, moonLakeZ-14, worldEdge.south, 59],
    [shore, moonLakeZ-24, worldEdge.south, 58]].map(([group, start, end, distance]) => ({ group, distance,
      box: new T.Box3(new T.Vector3(riverX(moonLakeZ)-30, -1, start), new T.Vector3(riverX(moonLakeZ)+35, 9, end)) }));
  const crossingBound = { group: crossing, distance: 70, box: new T.Box3().setFromObject(crossing).expandByScalar(3.5) };
  bounds.push(crossingBound);
  const frustum = new T.Frustum(), matrix = new T.Matrix4();
  const swayBamboo = (clusters, motion, still) => {
    for (const { group, phase } of clusters) {
      group.rotation.x = still ? 0 : .022 * Math.sin(motion * 1.13 + phase);
      group.rotation.z = still ? 0 :
        .037 * Math.sin(motion * .86 + phase) + .010 * Math.sin(motion * 2.26 + phase * .7);
    }
  };
  const mountPavilionBody = () => {
    if (pavilionBodyMounted) return;
    pavilionBodyMounted = true;
    solid(pavilionGroup, disk, wood, 0, -.09, 0, radius, .18, radius);
    teaOrigin = addPavilionBody(pavilionGroup, box, materials, colliders, keep);
    registerLamp(pavilionGroup, "moon-pavilion:main", [0, 2.23, 0], "#ffd098", 6.5, 13);
    registerLamp(pavilionGroup, "moon-pavilion:side", [2.63, 1.91, -.68], "#ffb966", 6.5, 9);
  };
  const mountPavilionRoof = () => {
    if (pavilionRoofMounted) return;
    pavilionRoofMounted = true;
    if (!pavilionBodyMounted) mountPavilionBody();
    addPavilionRoofAndLanterns(pavilionGroup, box, materials, amberGlass, keep);
    finishParts(pavilionGroup, tracked);
  };
  const mountLanding = () => {
    if (landingMounted) return;
    landingMounted = true;
    for (const [landingX, landingZ, side] of [[westX, westZ, -1], [eastX, eastZ, 1]]) {
      const lampX = landingX + side * .96, lampZ = landingZ + 1.07;
      addLandingLantern(crossing, box, materials, amberGlass, lampX, lampZ, keep);
      registerLamp(crossing, `moon-landing:${side}`, [lampX, ground(lampX, lampZ) + 1, lampZ], "#ffba72", 5.2, 6);
      colliders?.push([lampX, lampZ, .31]);
      bamboo.push(
        addLandingBamboo(crossing, landingX + side * 1.83, landingZ + 2.02, 3.64, 9, 623 + side, materials, keep, tracked),
        addLandingBamboo(crossing, landingX + side * 3.13, landingZ + 2.73, 4.20, 7, 309 + side, materials, keep, tracked),
      );
    }
    finishParts(crossing, tracked);
    crossingBound.box.setFromObject(crossing).expandByScalar(.35);
  };
  const mountLakeGrove = () => {
    if (groveMounted) return;
    groveMounted = true;
    lakeGrove = addLakeGrove(shore, mobile, tracked);
    if (useShoreBatches) lakeGrove.setBatchEnabled(true);
  };
  const mountPagoda = () => {
    if (pagodaMounted) return;
    pagodaMounted = true;
    pagoda = addMoonWatchingPagoda(shore, box, materials, amberGlass, registerLamp, keep, tracked);
    bounds[1].box.union(pagoda.bounds);
  };
  const mountPagodaDetails = () => {
    if (pagodaDetailsMounted) return;
    pagodaDetailsMounted = true;
    if (!pagodaMounted) mountPagoda();
    bounds[1].box.union(addMoonPagodaBamboo(shore, pagoda, materials, keep, tracked));
    const deadwood = [moonLakeZ-21, moonLakeZ-12].slice(0, mobile ? 1 : 2).map(z =>
      [riverX(z)-riverHalfWidth(z)-9, z, .86, 3.25, .27]);
    keep(addWoodlandDetails(shore, post, colliders, loadModels, tracked, deadwood, mobile));
  };
  const mountLakeWetland = () => {
    if (!wetland) wetland = addWetland(lake, mobile, loadModels, true, tracked);
  };
  const mountLakeMist = () => {
    if (!mist) mist = addCreekMist(lake, mobile, atmosphere.uniforms, true, tracked);
  };
  const mountLakeEcology = () => {
    if (!life) life = addEcology(lake, mobile, surfaces.pulse, undefined, loadModels, true);
  };
  let tier = 0;
  return {
    setStaticBatchEnabled(enabled) {
      useShoreBatches = enabled;
      return lakeGrove?.setBatchEnabled(enabled) ?? 0;
    },
    mountPavilionBody,
    mountPavilionRoof,
    mountLanding,
    mountLakeGrove,
    mountPagoda,
    mountPagodaDetails,
    mountShore() {
      mountLakeGrove();
      mountPagoda();
      mountPagodaDetails();
    },
    mountLakeWetland,
    mountLakeMist,
    mountLakeEcology,
    mountLakeLife() {
      mountLakeWetland();
      mountLakeMist();
      mountLakeEcology();
    },
    mountPavilionEffects() {
      if (teaFx) return;
      teaFx = new T.Group();
      teaFx.position.copy(pavilionGroup.position);
      detailFxGroup.add(teaFx);
      updateTeaSteam = addTeaSteam(teaFx, teaOrigin, keep);
      rippleTime = addLampRipples(teaFx, lampScale, keep);
    },
    setTier(value) { tier = value; },
    update(time, camera, weather, speed, near) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const {group, distance, box} of bounds) {
        group.visible = box.distanceToPoint(camera.position) < distance - 8 * tier && frustum.intersectsBox(box);
      }
      const still = calm.matches;
      const motion = still ? 0 : time;
      if (teaFx) teaFx.visible = crossing.visible;
      if (near && crossing.visible) {
        swayBamboo(bamboo, motion, still);
        updateTeaSteam?.(motion, still);
        if (rippleTime) rippleTime.value = motion;
      }
      if (near && shore.visible && pagoda) swayBamboo(pagoda.bamboo, motion, still);
      if (!near || !lake.visible) return;
      wetland?.(time);
      mist?.(time, weather === "fog" ? 1.8 : tier === 2 ? .68 : 1);
      life?.update(time, camera, speed, 0);
    },
    getObservationState: () => life?.getObservationState(),
    clearObservation: () => life?.clearObservation(),
    observe: (...args) => life?.observe(...args),
  };
}
