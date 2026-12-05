import * as T from "three";
import { mergeRigidParts } from "./static-meshes.js";
import { bridgeDeck, ground, riverHalfWidth, riverX, rng, southPaths, walkHeight } from "./terrain.js";

const turn = Math.PI * 2;
const up = new T.Vector3(0, 1, 0);

function part(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = !material.emissive?.r;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addScreen(parent, materials, keep, tracked, inRange) {
  const node = keep(new T.CylinderGeometry(1, 1, 1, 8));
  const blade = keep(new T.BufferGeometry());
  blade.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, 0, -.53, .29, .05, 0, .32, .13, .52, .30, -.01,
    -.39, .67, .07, 0, .65, .14, .44, .64, .04, 0, 1, -.14,
  ], 3));
  blade.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 4, 7, 5, 5, 7, 6]);
  blade.computeVertexNormals();
  const random = rng(38199);
  return [[80, 7.48, 3.62], [81.45, 7.35, 4.51], [83, 7.05, 4.96],
    [84.46, 6.87, 4.57], [86, 7.39, 3.97]].filter(([z]) => inRange(z)).map(([z, margin, height], index) => {
    const x = riverX(z) + riverHalfWidth(z) + margin;
    const root = new T.Group();
    root.name = "East-bank screening bamboo";
    root.position.set(x, ground(x, z), z);
    parent.add(root);
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.399, spread = .43 * Math.sqrt(i / 9);
      const dx = Math.cos(angle) * spread, dz = Math.sin(angle) * spread;
      const tall = height * (.72 + .33 * random()), radius = .021 + .023 * random();
      const leanX = .36 + .41 * random(), leanZ = Math.sin(angle) * (.24 + .38 * random());
      const bottom = ground(x + dx, z + dz) - root.position.y - .045;
      const stem = u => new T.Vector3(dx + leanX * u ** 2, bottom + tall * u, dz + leanZ * u ** 2);
      const stemCurve = new T.CatmullRomCurve3([0, .24, .54, .78, 1].map(stem));
      part(root, keep(new T.TubeGeometry(stemCurve, 15, radius, 7, false)), materials.cane, 0, 0, 0);
      for (let joint = 1; joint < 10; joint++) {
        const u = joint / 10;
        const origin = stem(u);
        const ring = part(root, node, materials.node, origin.x, origin.y, origin.z, radius * 1.12, .022, radius * 1.12);
        ring.quaternion.setFromUnitVectors(up, stem(u + .02).sub(origin).normalize());
        if (joint < 4 || (joint % 2 === 0 && i % 2 === 0)) continue;
        const bearing = angle + joint * 2.17;
        const reach = (.47 + .49 * random()) * (1.24 - .48 * u);
        const branch = new T.Vector3(Math.cos(bearing), .22 + .26 * random(), Math.sin(bearing)).multiplyScalar(reach);
        const tip = origin.clone().add(branch);
        const branchPoint = t => origin.clone().lerp(tip, t).setY(origin.y + branch.y * t + .11 * Math.sin(Math.PI * t));
        const curve = new T.CatmullRomCurve3([0, .33, .67, 1].map(branchPoint));
        part(root, keep(new T.TubeGeometry(curve, 7, .007, 5, false)), materials.cane, 0, 0, 0);
        for (let l = 0; l < 9; l++) {
          const along = .16 + .101 * l;
          const direction = bearing + (l % 2 ? -1 : 1) * (1.31 - .73 * along);
          const length = .19 + .23 * random();
          const axis = new T.Vector3(Math.cos(direction), .35 - .87 * random(), Math.sin(direction));
          const point = branchPoint(along);
          const leaf = part(root, blade, materials.leaves[(l + i) % 3], point.x, point.y, point.z,
            length * .27, length, length * .38);
          leaf.quaternion.setFromUnitVectors(up, axis.normalize());
          leaf.rotateY((l % 2 ? -.47 : .47) + .21 * random());
        }
      }
    }
    mergeRigidParts(root, root.children.slice(), tracked);
    return { root, phase: index * .68 + random() };
  });
}

function stationDistances() {
  const path = southPaths[1], endZ = 86;
  const last = path.findIndex(([, z]) => z >= endZ);
  const [ax, az] = path[last - 1], [bx, bz] = path[last];
  const points = [...path.slice(0, last), [T.MathUtils.lerp(ax, bx, (endZ - az) / (bz - az)), endZ]];
  let length = 0;
  const segments = points.slice(1).map(([x, z], i) => {
    const [px, pz] = points[i], dx = x - px, dz = z - pz, span = Math.hypot(dx, dz);
    const segment = { x: px, z: pz, tx: dx / span, tz: dz / span, start: length, end: length + span };
    length += span;
    return segment;
  });
  const approach = 2.6;
  const intervals = Math.round((length - approach) / 14);
  return Array.from({ length: intervals + 1 }, (_, i) => {
    const distance = T.MathUtils.lerp(approach, length, i / intervals);
    const { x, z, tx, tz, start } = segments.find(segment => distance <= segment.end);
    return { x: x + tx * (distance - start), z: z + tz * (distance - start), tx, tz };
  });
}

function flagstone(parent, material, keep, x, z, yaw, width, depth, color, random) {
  const outline = [[-.31, -.51], [-.52, -.25], [-.50, .27], [-.28, .47],
    [.29, .50], [.51, .31], [.48, -.25], [.29, -.49]];
  const corners = outline.map(([x, z]) => [x * width * (.9 + .2 * random()), z * depth * (.9 + .2 * random())]);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const top = new T.Color(color), edge = top.clone().multiplyScalar(.68);
  const positions = [0, walkHeight(x, z) + .024, 0], colors = top.toArray(), triangles = [];
  for (const [scale, lift, tint] of [[.84, .024, top], [1, .004, edge], [.99, -.065, edge]]) {
    for (const [u, v] of corners) {
      const px = scale * (u * cos + v * sin), pz = scale * (-u * sin + v * cos);
      positions.push(px, walkHeight(x + px, z + pz) + lift, pz);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  const count = corners.length;
  for (let i = 0; i < count; i++) {
    const a = i + 1, b = (i + 1) % count + 1;
    triangles.push(0, a, b);
    for (const ring of [0, count]) {
      triangles.push(a + ring, a + ring + count, b + ring, b + ring, a + ring + count, b + ring + count);
    }
  }
  const geometry = keep(new T.BufferGeometry());
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  part(parent, geometry, material, x, 0, z).castShadow = false;
}

export function addGardenReturn(scene, surfaces, materials, colliders, registerLamp, tracked, reducedMotion, inRange) {
  const keep = resource => (tracked.add(resource), resource);
  const finish = (color, roughness, options) => keep(new T.MeshStandardMaterial({ color, roughness, ...options }));
  const stone = finish("#677981", .88), rim = finish("#4b6066", .92), moss = finish("#526b43", .97);
  const screenMaterials = {
    cane: finish("#33634a", .72),
    node: finish("#739258", .79),
    leaves: ["#18543e", "#27734c", "#53905a"].map(color => finish(color, .78, { side: T.DoubleSide })),
  };
  const root = new T.Group();
  root.name = "East-bank garden return";
  scene.add(root);
  const bamboo = addScreen(root, screenMaterials, keep, tracked, inRange);
  const trail = new T.Group();
  trail.name = "Bluestone return trail lanterns and flagstones";
  root.add(trail);
  const lathe = profile => keep(new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 8));
  const plinth = lathe([[0, -.13], [.27, -.13], [.32, -.038], [.32, .04], [.29, .086],
    [.21, .108], [.185, .154], [.193, .202], [.145, .233], [.109, .307], [.092, .45],
    [.128, .492], [.201, .526], [.223, .568], [.197, .606], [0, .606]]);
  const cup = lathe([[0, .562], [.198, .562], [.20, .608], [.178, .64], [0, .64]]);
  const lantern = lathe([[0, .628], [.128, .628], [.156, .656], [.154, .805], [.128, .842], [0, .842]]);
  const canopy = lathe([[0, .816], [.203, .816], [.268, .836], [.293, .874], [.296, .909],
    [.259, .886], [.207, .907], [.150, .947], [.083, .987], [.054, 1.019], [0, 1.019]]);
  const finial = lathe([[0, 1.008], [.061, 1.008], [.072, 1.038], [.049, 1.061],
    [.042, 1.097], [.025, 1.118], [0, 1.14]]);
  const post = keep(new T.BoxGeometry(1, 1, 1));
  const mossChip = keep(new T.DodecahedronGeometry(1, 0));
  const stations = stationDistances(), random = rng(5194);
  const offsets = [1, 1, -1, 1, -1, 1, -1, -1, -1];
  const keyLights = new Set([1, Math.floor(stations.length / 2), stations.length - 1]);
  const tints = ["#849499", "#80908e", "#8f9d9f"];
  stations.forEach(({ x, z, tx, tz }, index) => {
    if (!inRange(z)) return;
    const side = offsets[index] ?? -1;
    const lx = x + 1.4 * side * tz, lz = z - 1.4 * side * tx;
    const y = ground(lx, lz);
    const scale = .9 + random() * .17;
    for (const [geometry, material] of [[plinth, stone], [cup, rim], [lantern, materials.amberGlass], [canopy, rim], [finial, stone]]) {
      part(trail, geometry, material, lx, y, lz, scale, scale, scale);
    }
    for (let i = 0; i < 8; i++) {
      const angle = turn * i / 8;
      part(trail, post, stone, lx + Math.sin(angle) * .167 * scale, y + .737 * scale,
        lz + Math.cos(angle) * .167 * scale, .029, .234 * scale, .035).rotation.y = angle;
    }
    for (let i = 0; i < 4; i++) {
      const angle = i * .43 + index * 2.17, distance = (.26 + random() * .035) * scale;
      const mx = lx + Math.sin(angle) * distance, mz = lz + Math.cos(angle) * distance;
      part(trail, mossChip, moss, mx, Math.max(y + .031, ground(mx, mz)), mz,
        .06 + random() * .036, .022, .039 + random() * .019).rotation.y = angle;
    }
    colliders.push([lx, lz, .32]);
    if (keyLights.has(index)) {
      registerLamp(trail, `return:${index}`, [lx - .21 * side * tz, y + .76 * scale, lz + .21 * side * tx], "#ffb968", 6.4, 9.5);
    }
    for (const [along, across, width, depth] of [[-.59, .73, .54, .43], [.07, .88, .67, .49],
      [.68, .66, .47, .40], [.34, -.81, .57, .40]]) {
      const sx = x + along * tx + across * side * tz, sz = z + along * tz - across * side * tx;
      if (bridgeDeck(sx, sz) !== null) continue;
      flagstone(trail, surfaces.rockMaterial, keep, sx, sz, Math.atan2(tx, tz) + (random() - .5) * .52,
        width, depth, tints[(index + Math.floor(random() * 3)) % 3], random);
    }
  });
  mergeRigidParts(trail, trail.children.filter(child => child.isMesh), tracked);

  return {
    update(t, dt, wind, sky) {
      const calm = reducedMotion === true || reducedMotion?.matches;
      for (const { root, phase } of bamboo) {
        root.rotation.x = calm ? 0 : wind * .012 * Math.sin(t * 1.07 + phase);
        root.rotation.z = calm ? 0 : wind * (.028 * Math.sin(t * .84 + phase) + .008 * Math.sin(t * 1.81 + phase));
      }
    },
  };
}
