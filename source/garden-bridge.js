import * as T from "three";
import { fitModel } from "./scene-model-placement.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { freezeLocalTransform } from "./static-meshes.js";
import { bridgeDeck, bridgeX, bridgeZ, ground, walkHeight } from "./terrain.js";

const ends = [-1, 1];
const halfLength = 8;
const halfWidth = 1.65;
const headOffset = 7.65;
const halfTurn = Math.PI / 3;
const up = new T.Vector3(0, 1, 0);

// Sample the authoritative curve just inside the inclusive end points.
const deck = x => bridgeDeck(bridgeX + T.MathUtils.clamp(x - bridgeX, -halfLength + 1e-10, halfLength - 1e-10), bridgeZ);

function bendToSurface(geometry, height) {
  const { position, normal } = geometry.attributes;
  const n = new T.Vector3();
  const step = .002;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const dx = (height(x + step, z) - height(x - step, z)) / (2 * step);
    const dz = (height(x, z + step) - height(x, z - step)) / (2 * step);
    position.setY(i, position.getY(i) + height(x, z));
    n.set(normal.getX(i) - dx * normal.getY(i), normal.getY(i), normal.getZ(i) - dz * normal.getY(i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

function shadeStone(geometry, tone) {
  const { position } = geometry.attributes;
  const colors = new Float32Array(position.count * 3);
  const blue = new T.Color(tone), lichen = new T.Color("#77856a"), tint = new T.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const patch = Math.sin(x * 7.3 - z * 4.1 + y * 5.3) * Math.cos(z * 6.2 + y * 3.8);
    const strata = Math.cos(x * 4.9 + y * 24.6 - z * 2.8);
    tint.copy(blue).lerp(lichen, Math.max(0, patch) * .18).multiplyScalar(.97 + .13 * patch + .05 * strata);
    tint.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
}

function ribbon(start, end, z, top, bottom, depth, steps = 64) {
  const outline = [];
  for (let i = 0; i <= steps; i++) {
    const x = T.MathUtils.lerp(start, end, i / steps);
    outline.push(new T.Vector2(x, top(x)));
  }
  for (let i = steps; i >= 0; i--) {
    const x = T.MathUtils.lerp(start, end, i / steps);
    outline.push(new T.Vector2(x, bottom(x)));
  }
  return new T.ExtrudeGeometry(new T.Shape(outline), { depth, bevelEnabled: false }).translate(0, 0, z - depth / 2);
}

function turned(x, y, z, profile, segments = 48, flutes = 0) {
  const geometry = new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), segments);
  if (flutes) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), pz = p.getZ(i);
      const scale = 1 + .072 * Math.cos(Math.atan2(px, pz) * flutes);
      p.setX(i, px * scale);
      p.setZ(i, pz * scale);
    }
    geometry.computeVertexNormals();
    // Match the normals across the duplicated angular seam.
    const n = geometry.attributes.normal;
    const last = segments * profile.length;
    const normal = new T.Vector3();
    for (let i = 0; i < profile.length; i++) {
      normal.set(n.getX(i) + n.getX(last + i), n.getY(i) + n.getY(last + i), n.getZ(i) + n.getZ(last + i)).normalize();
      n.setXYZ(i, ...normal);
      n.setXYZ(last + i, ...normal);
    }
  }
  return geometry.translate(x, y, z);
}

function stoneShaft(x, y, z) {
  const outline = [[-.14,-.19],[.14,-.19],[.195,-.135],[.195,.135],
    [.14,.19],[-.14,.19],[-.195,.135],[-.195,-.135]];
  const shape = new T.Shape(outline.map(([u, v]) => new T.Vector2(u, v)));
  return new T.ExtrudeGeometry(shape, { depth: 1.05, bevelEnabled: true, bevelSize: .014,
    bevelThickness: .018, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(x, y, z);
}

function stroke(points, radius, steps, sides = 8) {
  const line = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  return new T.TubeGeometry(line, steps, radius, sides, false);
}

// Six tiled faces sweep upwards at the eaves, with raised corner ridges.
const canopy = [[.39,.244],[.351,.226],[.294,.243],[.23,.287],[.153,.344],[.066,.388],[.014,.401]];

function hexPoint(corner, radius, rise) {
  return new T.Vector3(Math.sin(corner * halfTurn) * radius, rise, Math.cos(corner * halfTurn) * radius);
}

function canopyFace(corner, x, y, z) {
  const positions = [], uvs = [], indices = [];
  const divisions = 30;
  canopy.forEach(([radius, rise], row) => {
    const a = hexPoint(corner, radius, rise), b = hexPoint(corner + 1, radius, rise);
    for (let col = 0; col <= divisions; col++) {
      const u = col / divisions, p = a.clone().lerp(b, u);
      const roll = .011 * (.5 + .5 * Math.cos(u * Math.PI * 12)) ** 2;
      p.y += .033 * Math.abs(2 * u - 1) ** 7 * (1 - row / (canopy.length - 1)) + roll;
      positions.push(x + p.x, y + p.y, z + p.z);
      uvs.push(u, row / (canopy.length - 1));
      if (row > 0 && col > 0) {
        const d = row * (divisions + 1) + col, c = d - 1, b = d - divisions - 1, a = b - 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildGardenBridge(scene, surfaces, materials, colliders, registerLamp, tracked) {
  const { wood = surfaces.woodMaterial, post = surfaces.barkMaterial, metal, amberGlass } = materials;
  const arch = surfaces?.archTextures || {};
  const woodTex = surfaces?.archPbr?.wood ?? (arch.wood ? { map: arch.wood, bumpMap: arch.wood, bumpScale: .02 } : {});
  const tileTex = surfaces?.archPbr?.tile ?? (arch.tile ? { map: arch.tile, bumpMap: arch.tile, bumpScale: .024 } : {});
  const stoneTex = surfaces?.archPbr?.plaster ?? (arch.plaster ? { bumpMap: arch.plaster, bumpScale: .022 } : {});
  const stone = new T.MeshStandardMaterial({ ...stoneTex, vertexColors: true, roughness: .91, envMapIntensity: .28 });
  const walnut = new T.MeshStandardMaterial({ ...woodTex, color: "#784d3b", roughness: .70, envMapIntensity: .36 });
  const lacquer = new T.MeshStandardMaterial({ ...woodTex, color: "#52322b", roughness: .60, envMapIntensity: .38 });
  const gold = new T.MeshStandardMaterial({ color: "#bb8950", metalness: .54, roughness: .46, envMapIntensity: .65 });
  const tile = new T.MeshStandardMaterial({ ...tileTex, color: "#4a6164", metalness: .02, roughness: .68, side: T.DoubleSide, envMapIntensity: 1.05 });
  const bridgeParts = new Map(), postParts = new Map();
  const postFallback = new T.Group(), postPositions = [];
  let partsByMaterial = bridgeParts;
  const rounded = new RoundedBoxGeometry(1, 1, 1, 2, .065);
  const millwork = new RoundedBoxGeometry(1, 1, 1, 1, .065);
  const group = new T.Group();
  group.name = "Creek bridge · carved walnut and bluestone";

  function add(material, geometry, tone = "#79868a") {
    if (material === stone) shadeStone(geometry, tone);
    if (geometry.index) {
      const unindexed = geometry.toNonIndexed();
      geometry.dispose();
      geometry = unindexed;
    }
    if (!partsByMaterial.has(material)) partsByMaterial.set(material, []);
    partsByMaterial.get(material).push(geometry);
  }

  function block(material, x, y, z, w, h, d, options = {}) {
    const { height, tone, yaw = 0, grain = 0, bevel, detail = false } = options;
    const geometry = bevel ? new RoundedBoxGeometry(w, h, d, 2, bevel) : (detail ? millwork : rounded).clone().scale(w, h, d);
    if (grain) {
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, .33 * position.getZ(i) + Math.sin(grain * 1.93),
          1.21 * (position.getX(i) + position.getY(i)) + Math.cos(grain * 3.74));
      }
    }
    geometry.rotateY(yaw).translate(x, y, z);
    add(material, height ? bendToSurface(geometry, height) : geometry, tone);
  }

  function tie(material, from, to, width, depth = width) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to);
    const axis = b.clone().sub(a), center = a.lerp(b, .5);
    const rotation = new T.Quaternion().setFromUnitVectors(up, axis.clone().normalize());
    add(material, millwork.clone().scale(width, axis.length(), depth).applyQuaternion(rotation).translate(...center));
  }

  const plankCount = 37, pitch = 2 * halfLength / plankCount;
  const joint = i => .0045 + .0015 * Math.sin(i * 2.2);
  for (let i = 0; i < plankCount; i++) {
    const a = bridgeX - halfLength + pitch * i + (i > 0 ? joint(i) : 0);
    const b = bridgeX - halfLength + pitch * (i + 1) - (i + 1 < plankCount ? joint(i + 1) : 0);
    const x = (a + b) / 2;
    block(wood, x, -.093, bridgeZ, b - a, .186, 2 * halfWidth, { height: deck, grain: i + 1, bevel: .012 });
    for (const side of ends) {
      const z = bridgeZ + side * 1.31;
      add(metal, new T.CylinderGeometry(.020, .024, .013, 10).translate(x, deck(x) + .003, z));
    }
  }

  const left = bridgeX - headOffset, right = bridgeX + headOffset;
  for (const side of ends) {
    const bearingZ = bridgeZ + side * 1.29;
    const railZ = bridgeZ + side * halfWidth;
    const ribTop = x => deck(x) - .208 - .67 * (Math.abs(x - bridgeX) / halfLength) ** 2.2;
    add(post, ribbon(left, right, bearingZ, x => deck(x) - .153, x => deck(x) - .337, .27));
    add(post, ribbon(left, right, bearingZ, ribTop, x => ribTop(x) - .31, .34));
    add(walnut, ribbon(left, right, bearingZ, x => ribTop(x) - .26, x => ribTop(x) - .29, .36));
    for (const end of ends) for (const offset of [3.48, 4.64, 5.8, 6.96]) {
      const x = bridgeX + end * offset, low = ribTop(x) - .055, high = deck(x) - .245;
      block(post, x, (low + high) / 2, bearingZ, .19, high - low, .23);
    }
    for (const [rise, thickness, width] of [[0, .22, .19], [.036, .06, .21]]) {
      add(lacquer, ribbon(left, right, railZ - side * .043,
        x => deck(x) + rise + thickness / 2, x => deck(x) + rise - thickness / 2, width));
    }
    for (const [rise, h, d, mat] of [[.138,.095,.14,walnut],[.508,.044,.09,lacquer],
      [1.026,.105,.19,walnut],[1.078,.047,.225,lacquer]]) {
      add(mat, ribbon(left, right, railZ, x => deck(x) + rise + h / 2, x => deck(x) + rise - h / 2, d));
    }

    const posts = Array.from({ length: 7 }, (_, i) => T.MathUtils.lerp(left, right, i / 6));
    const guardZ = railZ + side * .08;
    const guardSteps = Math.ceil((right - left) / .44);
    for (let step = 1; step < guardSteps; step++) {
      colliders.push([T.MathUtils.lerp(left, right, step / guardSteps), guardZ, .26]);
    }
    partsByMaterial = postParts;
    for (const x of posts.slice(1, -1)) {
      const y = deck(x);
      postPositions.push([x, y - .066, railZ]);
      block(walnut, x, y + .524, railZ, .175, 1.18, .185);
      block(lacquer, x, y + .103, railZ, .205, .145, .217);
      block(walnut, x, y + 1.084, railZ, .263, .074, .267);
      block(lacquer, x, y + 1.141, railZ, .23, .06, .229);
      const cap = [[0,0],[.098,0],[.098,.025],[.072,.052],[.047,.068],[.016,.091],[0,.095]];
      add(walnut, turned(x, y + 1.158, railZ, cap, 24, 4));
      for (const face of ends) {
        const front = railZ + face * .092;
        block(lacquer, x, y + .634, front, .076, .386, .015);
        const border = [[-.044,.42],[.044,.42],[.044,.82],[-.044,.82],[-.044,.42]];
        add(walnut, stroke(border.map(([u, v]) => [x + u, y + v, front + face * .008]), .009, 26, 5));
      }
    }

    partsByMaterial = bridgeParts;

    // Opposing square spirals repeat in three panels in each baluster bay.
    const fret = [[-.50,.16],[-.50,.832],[.26,.832],[.26,.545],[-.20,.545],[-.20,.70],[.04,.70]];
    for (let bay = 0; bay < posts.length - 1; bay++) {
      const a = posts[bay] + (bay === 0 ? .20 : .09);
      const b = posts[bay + 1] - (bay === posts.length - 2 ? .20 : .09);
      const spacing = (b - a) / 3;
      for (let panel = 0; panel < 3; panel++) {
        const x = a + spacing * (panel + .5), z = railZ - side * .031;
        for (const flip of ends) {
          const points = fret.map(([u, v]) => [x + flip * u * (spacing - .085), flip === 1 ? v : 1.129 - v]);
          for (let i = 1; i < points.length; i++) {
            const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
            block(walnut, (ax + bx) / 2, (ay + by) / 2, z, Math.abs(ax - bx) + .042,
              Math.abs(ay - by) + .042, .064, { height: deck, detail: true });
          }
        }
      }
    }
  }

  for (let i = -6; i <= 6; i++) {
    const x = bridgeX + i * 1.16;
    block(post, x, deck(x) - .27, bridgeZ, .23, .28, 3.3);
  }

  for (const end of ends) {
    const x = bridgeX + end * headOffset;
    for (const side of ends) {
      const z = bridgeZ + side * 1.68;
      const bearingZ = bridgeZ + side * 1.29, pierX = x - end * .94;
      const pierTop = deck(pierX) - .25;
      const footing = Math.min(ground(pierX - end * .53, bearingZ - .42),
        ground(pierX - end * .53, bearingZ + .42), pierTop - .7) - .22;
      block(stone, pierX + end * .13, footing + .19, bearingZ, 1.41, .38, .94, { tone: "#667572" });
      const courses = Math.ceil((pierTop - footing - .38) / .23);
      for (let row = 0; row < courses; row++) {
        const h = (pierTop - footing - .38) / courses;
        block(stone, pierX + end * .13, footing + .38 + (row + .5) * h, bearingZ,
          1.19 - .03 * row, h - .008, .79, { tone: row % 2 ? "#84918e" : "#738186" });
      }
      block(stone, pierX, pierTop, bearingZ, 1.32, .12, .86, { tone: "#8c9997" });

      const y = Math.max(deck(x), ground(x, z));
      block(stone, x, (deck(x) + y) / 2 - .145, z, .66, y - deck(x) + .32, .66, { tone: "#687a7e" });
      for (const [rise, w, h, tone] of [[.031,.68,.13,"#7b8c8d"],[.133,.577,.11,"#899794"],
        [.212,.484,.09,"#748489"],[1.242,.46,.09,"#8e9b99"],[1.305,.505,.058,"#738187"]]) {
        block(stone, x, y + rise, z, w, h, w, { tone });
      }
      add(stone, stoneShaft(x, y + .231, z), "#81918f");
      for (let face = 0; face < 4; face++) {
        const angle = face * Math.PI / 2, sn = Math.sin(angle), cs = Math.cos(angle);
        for (const [u, v, w, h] of [[-.109,.722,.024,.699],[.109,.722,.024,.699],
          [0,.376,.23,.028],[0,1.068,.23,.028]]) {
          block(stone, x + cs * u + sn * .191, y + v, z - sn * u + cs * .191,
            w, h, .022, { yaw: angle, tone: "#929e9d" });
        }
        for (const petal of [-1, 0, 1]) {
          const leaf = new T.Shape();
          leaf.moveTo(0, 0);
          leaf.quadraticCurveTo(-.047, .09, .014 * petal, .205);
          leaf.quadraticCurveTo(.047, .09, 0, 0);
          const relief = new T.ExtrudeGeometry(leaf, { depth: .02, bevelEnabled: false, curveSegments: 10 });
          add(stone, relief.rotateZ(-petal * .43).rotateY(angle)
            .translate(x + sn * .189, y + .639, z + cs * .189), "#99a7a0");
        }
      }
      const collar = [[.16,0],[.203,.025],[.228,.061],[.238,.092],[.203,.138],[.156,.174],[.151,.193]];
      const bud = [[.128,0],[.160,.035],[.18,.092],[.174,.163],[.147,.223],[.105,.278],[.062,.32],[.024,.368],[0,.386]];
      add(stone, turned(x, y + 1.32, z, collar, 72, 12), "#91a29e");
      add(stone, turned(x, y + 1.50, z, bud, 72, 9), "#a3b0a8");
      colliders.push([x, z, .36]);

      const lx = x - end * .86, lz = z + side * .13, ly = y + 1.76;
      const arm = [[x, y + 1.05, z + side * .20],[x, y + 1.61, z + side * .255],
        [x - end * .10, y + 2.25, z + side * .262],[x - end * .54, y + 2.42, lz],[lx, y + 2.31, lz]];
      add(lacquer, stroke(arm, .057, 36, 10));
      add(walnut, stroke([[x, y + 1.33, z + side * .226],[x - end * .25, y + 1.89, z + side * .235],
        [x - end * .58, y + 2.12, lz],[lx + end * .09, y + 2.33, lz]], .027, 22));
      block(metal, x, y + 1.086, z + side * .217, .17, .155, .067);
      tie(metal, [lx, ly + .412, lz], [lx, y + 2.312, lz], .025);

      add(amberGlass, new T.CylinderGeometry(.232, .201, .365, 6).translate(lx, ly - .005, lz));
      add(lacquer, new T.CylinderGeometry(.263, .213, .089, 6).translate(lx, ly - .208, lz));
      add(gold, new T.CylinderGeometry(.255, .247, .019, 6).translate(lx, ly - .169, lz));
      add(lacquer, new T.CylinderGeometry(.304, .253, .057, 6).translate(lx, ly + .191, lz));
      add(gold, turned(lx, ly - .334, lz, [[0,0],[.029,.033],[.04,.051],[.056,.067],[.029,.091],[0,.105]], 18));
      for (let corner = 0; corner < 6; corner++) {
        const a = hexPoint(corner, .222, -.182), b = hexPoint(corner, .257, .193);
        const position = p => [lx + p.x, ly + p.y, lz + p.z];
        tie(lacquer, position(a), position(b), .031);
        const c = hexPoint(corner + 1, .222, -.182), d = hexPoint(corner + 1, .257, .193);
        for (const u of [.23, .77]) {
          const bottom = a.clone().lerp(c, u), top = b.clone().lerp(d, u);
          bottom.multiply(new T.Vector3(1.017, 1, 1.017));
          top.multiply(new T.Vector3(1.017, 1, 1.017));
          tie(gold, position(bottom), position(bottom.clone().lerp(top, .22)), .012);
          tie(gold, position(top), position(top.clone().lerp(bottom, .22)), .012);
        }
        add(tile, canopyFace(corner, lx, ly, lz));
        add(lacquer, stroke(canopy.map(([r, h], row) =>
          position(hexPoint(corner, r, h + .044 * (1 - row / (canopy.length - 1)) + .010))), .017, 20, 6));
        const tip = hexPoint(corner, .39, .281);
        add(gold, new T.SphereGeometry(.022, 10, 7).translate(...position(tip)));
      }
      if (end === side) {
        registerLamp(group, `bridge:${end}`, [lx, ly, lz], "#ffb260", 6.2, 11);
      }
    }

    for (let row = 0; row < 4; row++) {
      const cx = bridgeX + end * (halfLength + .37 + row * .71);
      const rows = row % 2 ? [[-.87,1.69],[.87,1.69]] : [[-1.17,1.09],[0,1.18],[1.17,1.09]];
      rows.forEach(([offset, width], column) => {
        block(stone, cx, -.056, bridgeZ + offset, .692, .154, width,
          { height: walkHeight, tone: ["#879591", "#7d8c91", "#919c98"][(row + column) % 3] });
      });
      for (const side of ends) {
        block(stone, cx, .021, bridgeZ + side * 1.79, .704, .33, .24, { height: walkHeight, tone: "#718187" });
        block(stone, cx, .187, bridgeZ + side * 1.79, .704, .066, .29, { height: walkHeight, tone: "#899893" });
      }
    }
  }

  rounded.dispose();
  millwork.dispose();
  group.add(postFallback);
  for (const [batches, parent] of [[bridgeParts, group], [postParts, postFallback]]) {
    for (const [material, parts] of batches) {
      const geometry = mergeGeometries(parts);
      for (const part of parts) part.dispose();
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = material !== amberGlass;
      mesh.receiveShadow = material !== amberGlass;
      freezeLocalTransform(mesh);
      parent.add(mesh);
      tracked.add(geometry);
      tracked.add(material);
    }
  }
  freezeLocalTransform(group);
  scene.add(group);
  const postClones = [], postBatches = [];
  let batchPosts = false;
  function setPostBatchEnabled(enabled) {
    batchPosts = enabled;
    if (enabled && postClones.length && !postBatches.length) {
      const copies = new Map();
      for (const clone of postClones) {
        clone.updateWorldMatrix(true, true);
        clone.traverse(mesh => {
          if (!mesh.isMesh) return;
          const material = mesh.material;
          if (mesh.isSkinnedMesh || mesh.isInstancedMesh || Array.isArray(material) ||
              material.transparent || mesh.morphTargetInfluences || !mesh.visible ||
              material.onBeforeCompile !== T.Material.prototype.onBeforeCompile) return;
          const key = [mesh.geometry.id, material.id, mesh.layers.mask, mesh.castShadow,
            mesh.receiveShadow, mesh.renderOrder, mesh.frustumCulled].join("/");
          if (!copies.has(key)) copies.set(key, []);
          copies.get(key).push(mesh);
        });
      }
      const inverse = group.matrixWorld.clone().invert(), transform = new T.Matrix4();
      for (const meshes of copies.values()) {
        if (meshes.length < 2 || meshes.some(mesh => mesh.matrixWorld.determinant() <= 0)) continue;
        const first = meshes[0];
        const batch = new T.InstancedMesh(first.geometry, first.material, meshes.length);
        batch.name = "Carved bridge posts static batch";
        batch.layers.mask = first.layers.mask;
        batch.castShadow = first.castShadow;
        batch.receiveShadow = first.receiveShadow;
        batch.renderOrder = first.renderOrder;
        batch.frustumCulled = first.frustumCulled;
        meshes.forEach((mesh, index) => batch.setMatrixAt(index, transform.multiplyMatrices(inverse, mesh.matrixWorld)));
        batch.computeBoundingSphere();
        group.add(batch);
        tracked.add(batch);
        postBatches.push({ batch, meshes });
      }
    }
    for (const { batch, meshes } of postBatches) {
      batch.visible = enabled;
      for (const mesh of meshes) mesh.visible = !enabled;
    }
    return enabled ? postBatches.reduce((total, { meshes }) => total + meshes.length - 1, 0) : 0;
  }
  return {
    group,
    setPostBatchEnabled,
    setPostModel(source) {
      const postModel = fitModel(source, [.267, 1.319, .267]);
      if (!postModel) return;
      for (const position of postPositions) {
        // All posts in this bridge share geometry and materials.
        const instance = postModel.clone(true);
        instance.position.set(...position);
        group.add(instance);
        postClones.push(instance);
      }
      postFallback.visible = false;
      if (batchPosts) setPostBatchEnabled(true);
    },
  };
}
