import { freezeLocalTransform } from "./static-meshes.js";
import * as T from "three";
import { bankDistance, bridgeZ, corridorClearance, fishingDeck, ground, moonLakeZ, nearPath, riverHalfWidth, riverX, rng, waterLevel as waterY, worldEdge } from "./terrain.js";
import { onModelsReady } from "./model-kit.js";

const tau = Math.PI * 2;

function paintedGeometry(points, indices, colors) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function padShape() {
  const p = [0, -0.015, 0], colors = [], indices = [];
  const vein = new T.Color("#a0ab76"), emerald = new T.Color("#647f66");
  const dark = new T.Color("#475e52");
  const count = 36;
  colors.push(...vein.toArray());
  for (const ring of [0.37, 0.77, 1]) {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const a = 0.23 + t * (tau - .50);
      const radius = (0.97 + Math.sin(a * 5 + 2) * .05 + Math.sin(a * 13) * .024) * ring;
      const curl = Math.sin(a * 3 + .46) * .031 + Math.sin(a * 8) * .021;
      p.push(Math.cos(a) * radius, (.035 + curl) * ring ** 3 + .013 * ring * Math.sin(a * 3),
        Math.sin(a) * radius * .86);
      const paint = emerald.clone().lerp(ring === 1 ? vein : dark, ring === 1 ? .28 : .17);
      paint.multiplyScalar(.92 + .08 * Math.sin(a * 4 + ring * 2));
      colors.push(...paint.toArray());
      const offset = 1 + (ring === .37 ? 0 : ring === .77 ? 1 : 2) * (count + 1);
      if (i < count && ring === .37) indices.push(0, offset + i + 1, offset + i);
      if (i < count && ring !== .37) {
        const inner = offset + i - count - 1, edge = offset + i;
        indices.push(inner, inner + 1, edge, edge, inner + 1, edge + 1);
      }
    }
  }
  return paintedGeometry(p, indices, colors);
}

function blossomShape() {
  const positions = [], indices = [], colors = [];
  const base = new T.Color("#d68e80"), pink = new T.Color("#f5c9c3"), ivory = new T.Color("#fff0d1");
  for (let layer = 0; layer < 3; layer++) {
    const count = 9 - layer;
    for (let i = 0; i < count; i++) {
      const angle = i * tau / count + layer * .41;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const start = positions.length / 3;
      const length = 0.93 - .165 * layer;
      for (let j = 0; j <= 6; j++) {
        const t = j / 6;
        const width = Math.sin(t ** 1.25 * Math.PI) ** .8 * (.228 - layer * .026);
        for (const side of [-1, 0, 1]) {
          const offset = width * side;
          const spread = .075 + t * length;
          positions.push(spread * dx - dz * offset,
            .03 + t * t * (.24 + layer * .19) + Math.abs(side) * width * .42,
            spread * dz + dx * offset);
          const tint = base.clone().lerp(layer ? ivory : pink, .17 + t * .83);
          tint.multiplyScalar(1.04 - Math.abs(side) * .15);
          colors.push(...tint.toArray());
        }
        if (j) for (let k = 0; k < 2; k++) {
          const a = start + (j - 1) * 3 + k, b = a + 3;
          indices.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
    }
  }
  const gold = new T.Color("#e8ab5c");
  const center = positions.length / 3;
  positions.push(0, .27, 0);
  colors.push(...gold.toArray());
  for (let i = 0; i <= 12; i++) {
    const a = tau * i / 12;
    positions.push(.17 * Math.cos(a), .17, .17 * Math.sin(a));
    colors.push(...ivory.toArray());
    if (i) indices.push(center, center + i + 1, center + i);
  }
  return paintedGeometry(positions, indices, colors);
}

function stalksShape(seed, cattails) {
  const random = rng(seed);
  const positions = [], indices = [], colors = [];
  const base = new T.Color("#57573a"), green = new T.Color("#a7b17a"), straw = new T.Color("#c9ae79");
  const husk = new T.Color("#a88059"), umber = new T.Color("#70503d");
  const tint = new T.Color(), tip = new T.Color();
  function point(x, y, z, color, light = 1) {
    positions.push(x, y, z);
    colors.push(color.r * light, color.g * light, color.b * light);
    return positions.length / 3 - 1;
  }
  for (let i = 0; i < (cattails ? 7 : 9); i++) {
    const x = (random() - .5) * .76, z = (random() - .5) * .63;
    const angle = random() * tau, dx = Math.cos(angle), dz = Math.sin(angle);
    const height = .36 + random() * .68, lean = .18 + random() * .49;
    const width = .017 + random() * .026;
    tip.copy(green).lerp(straw, i % 4 === 0 ? .84 : random() * .36);
    const start = positions.length / 3;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const span = width * (.40 + .64 * Math.sin(t * Math.PI)) * (1 - .96 * t ** 3);
      const flex = lean * t * t, rise = height * (t - t ** 4 * lean * .55);
      const bx = x + dx * flex, bz = z + dz * flex;
      tint.copy(base).lerp(tip, .12 + t * .88);
      point(bx - dz * span, rise - span * .19, bz + dx * span, tint, .73);
      point(bx + dx * span * .52, rise, bz + dz * span * .52, tint, 1.07);
      point(bx + dz * span, rise - span * .34, bz - dx * span, tint, .87);
      if (j) for (let side = 0; side < 2; side++) {
        const a = start + (j - 1) * 3 + side, b = a + 3;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }
  if (cattails) for (let i = 0; i < 3; i++) {
    const x = (random() - .5) * .62, z = (random() - .5) * .55;
    const height = .86 + random() * .36, angle = random() * tau;
    const leanX = Math.cos(angle) * .15, leanZ = Math.sin(angle) * .15;
    const width = .028 + random() * .012;
    const start = positions.length / 3, sides = 5;
    const rings = [[0, .013, base], [.47, .010, green], [.79, .010, straw],
      [.80, width * .8, umber], [.86, width, husk], [.98, width * .83, umber], [1, .005, husk]];
    rings.forEach(([t, radius, paint], row) => {
      for (let side = 0; side < sides; side++) {
        const yaw = angle + side * tau / sides;
        point(x + leanX * t * t + radius * Math.cos(yaw), height * t,
          z + leanZ * t * t + radius * Math.sin(yaw), paint, .89 + side * .035);
        if (row) {
          const a = start + (row - 1) * sides + side, b = a + sides;
          const next = start + (row - 1) * sides + (side + 1) % sides;
          indices.push(a, b, next, next, b, next + sides);
        }
      }
    });
  }
  return paintedGeometry(positions, indices, colors);
}

function bankHerbShape(seed, flowering) {
  const random = rng(seed);
  const positions = [], indices = [], colors = [];
  const root = new T.Color(flowering ? "#455947" : "#354d3e");
  const leaf = new T.Color(flowering ? "#91a66e" : "#699977");
  const petal = new T.Color("#d8d1a2"), pollen = new T.Color("#b99453");
  const tint = new T.Color();
  function point(x, y, z, color, light = 1) {
    positions.push(x, y, z);
    colors.push(color.r * light, color.g * light, color.b * light);
  }

  for (let i = 0; i < (flowering ? 7 : 8); i++) {
    const angle = i * 2.40 + random() * .38;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const length = .19 + random() * (flowering ? .24 : .37);
    const height = .055 + random() * .31;
    const width = length * (flowering ? .22 : .31);
    const start = positions.length / 3;
    for (let row = 0; row <= 4; row++) {
      const t = row / 4;
      const blade = Math.sin(Math.PI * t ** (flowering ? 1.0 : .66));
      const span = blade * width + .0015;
      const reach = length * t, rise = height * Math.sin(t * 1.88);
      const x = dx * reach, z = dz * reach;
      tint.copy(root).lerp(leaf, .25 + .67 * t);
      point(x - dz * span, rise - span * .20, z + dx * span, tint, .85);
      point(x, rise + span * .24, z, tint, 1.13);
      point(x + dz * span, rise - span * .33, z - dx * span, tint, .94);
      if (row) for (let edge = 0; edge < 2; edge++) {
        const a = start + (row - 1) * 3 + edge, b = a + 3;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }

  if (flowering) for (let i = 0; i < 4; i++) {
    const angle = i * 2.39, x = Math.cos(angle) * .15, z = Math.sin(angle) * .15;
    const height = .26 + random() * .20;
    const start = positions.length / 3;
    point(x * .33 - .006, 0, z * .33, root);
    point(x * .33 + .006, 0, z * .33, root);
    point(x - .003, height, z, leaf);
    point(x + .003, height, z, leaf);
    point(x * .33, 0, z * .33 - .006, root);
    point(x * .33, 0, z * .33 + .006, root);
    point(x, height, z - .003, leaf);
    point(x, height, z + .003, leaf);
    indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3,
      start + 4, start + 6, start + 5, start + 5, start + 6, start + 7);
    const center = start + 8;
    point(x, height + .006, z, pollen);
    for (let j = 0; j < 5; j++) {
      const turn = angle + j * tau / 5;
      const dx = Math.cos(turn), dz = Math.sin(turn), edge = center + 1 + j * 3;
      point(x + dx * .028 - dz * .016, height + .016, z + dz * .028 + dx * .016, petal, .86);
      point(x + dx * .048, height + .021, z + dz * .048, petal);
      point(x + dx * .028 + dz * .016, height + .013, z + dz * .028 - dx * .016, petal, .94);
      indices.push(center, edge, edge + 1, center, edge + 1, edge + 2);
    }
  }
  return paintedGeometry(positions, indices, colors);
}

function fallenLeafShape() {
  const faded = new T.Color("#b68c5d"), copper = new T.Color("#9a603c");
  const crease = new T.Color("#d0a577");
  return paintedGeometry(
    [0, .02, -.55, -.22, .09, -.24, -.31, -.01, .12, 0, .08, .63,
      .27, .035, .24, .21, .13, -.16, 0, -.03, .04],
    [6, 0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0],
    [copper, faded, copper, faded, copper, faded, crease].flatMap((tint) => tint.toArray()),
  );
}

function clearBank(x, z, side, pathMargin) {
  if (nearPath(x, z) < pathMargin || Math.abs(z - bridgeZ) < 2.4) return false;
  if (side < 0 && (Math.abs(z - 14.2) < 1.6 || Math.abs(z - 18) < 1.3)) return false;
  return Math.abs(z - fishingDeck.z) >= fishingDeck.depth * .5 + .85 ||
    Math.abs(x - fishingDeck.x) >= fishingDeck.width * .5 + .78;
}

export function addWetland(scene, mobile, loadModels = onModelsReady, lake = false, tracked) {
  const random = rng(693198);
  const clock = { value: 0 };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const matrix = new T.Object3D();
  function material(floating, veined = false) {
    const options = {
      vertexColors: true, side: T.DoubleSide,
      emissive: floating ? "#6d652f" : "#5a4c25", emissiveIntensity: floating ? .14 : .15,
    };
    const brush = veined ? new T.MeshStandardMaterial({ ...options, roughness: .76 })
      : new T.MeshLambertMaterial(options);
    brush.onBeforeCompile = (shader) => {
      shader.uniforms.marshTime = clock;
      const leafVaryings = veined ? "varying vec2 leafPlane;\nvarying float leafAge;\n" : "";
      shader.vertexShader = "uniform float marshTime;\n" + leafVaryings + shader.vertexShader;
      const sway = floating
        ? "transformed.y += sin(marshTime * 1.45 + origin.x * 1.2 + origin.y * .6) * .031 + position.x * cos(marshTime * 1.1 + origin.y) * .048;"
        : "float flex = position.y * position.y; transformed.x += sin(marshTime * 1.5 + origin.x * .45 + origin.y * .31) * flex * .165; transformed.z += cos(marshTime * 1.8 + origin.y * .43) * flex * .09;";
      const colorVariation = veined
        ? "leafPlane = position.xz;\nleafAge = fract(sin(dot(origin, vec2(9.31, 17.17))) * 6154.0);\n" : "";
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nvec2 origin = instanceMatrix[3].xz;\n" + colorVariation + sway);
      if (veined) {
        shader.fragmentShader = leafVaryings + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
          vec2 fan = (leafPlane + vec2(.012,0.)) * vec2(1.,1.16);
          float radius = length(fan);
          float ray = atan(fan.y, fan.x) * 2.39 + sin(radius * 5.8) * .105;
          float veinField = abs(fract(ray + .5) - .5) * radius;
          float veinWidth = mix(.031, .012, min(radius, 1.0));
          float vein = 1.0 - smoothstep(veinWidth, veinWidth + max(.004, fwidth(veinField)), veinField);
          float branches = abs(fract(ray * 2. + radius * 4.4 + sin(ray) * .15) - .5) * radius;
          float hairline = 1.0 - smoothstep(.009, .009 + max(.004, fwidth(branches)), branches);
          float readable = 1.0 - smoothstep(.018, .20, fwidth(radius));
          float rim = smoothstep(.72, 1.03, radius + sin(ray * 6.1) * .033);
          float aging = smoothstep(.31, .95, leafAge);
          float freckles = sin(fan.x * 28. + sin(fan.y * 11.)) * sin(fan.y * 24. + fan.x * 9.);
          vec3 pigment = mix(vec3(.81, 1.08, .87), vec3(1.17, .93, .67), aging);
          diffuseColor.rgb *= pigment * (1. + (vein * .40 + hairline * .12) * readable);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.85, .67, .55),
            rim * (.16 + aging * .54 + freckles * .19 * readable));
          float wetFilm = smoothstep(.36, .81, .39 + .17 * sin(fan.x * 14. - fan.y * 9.)
            + .14 * cos(fan.y * 12. + fan.x * 5.) + vein * .10) * (1. - rim * .70);`);
        shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor = mix(.80, .32, wetFilm);");
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
          float facing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float glaze = facing * facing * facing * (.10 + .34 * wetFilm);
          outgoingLight += mix(vec3(.051,.094,.108), vec3(.114,.116,.068), aging) * glaze;
          #include <opaque_fragment>`);
      }
    };
    brush.customProgramCacheKey = () => veined ? "wetland-veined-pads" : floating ? "wetland-floating" : "wetland-reeds";
    tracked?.add(brush);
    return brush;
  }

  function batch(name, geometry, brush, placements) {
    tracked?.add(geometry);
    if (!placements.length) return null;
    const mesh = new T.InstancedMesh(geometry, brush, placements.length);
    mesh.name = name;
    placements.forEach(([x, y, z, size, yaw, tint, height], i) => {
      matrix.position.set(x, y, z);
      matrix.scale.set(size, height ?? size, size);
      matrix.rotation.set(0, yaw, 0);
      matrix.updateMatrix();
      mesh.setMatrixAt(i, matrix.matrix);
      mesh.setColorAt(i, tint);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += .35;
    freezeLocalTransform(mesh);
    scene.add(mesh);
    return mesh;
  }
  const pads = [], flowers = [], reeds = [], cattails = [];
  const olive = new T.Color("#bec391"), light = new T.Color("#f6deb0");
  for (const [center, side, extent] of (lake ? [[moonLakeZ - 5, -1, 4.8], [moonLakeZ + 6, 1, 4.5]] :
    [[13, -1, 3.8], [20.3, -1, 3.1], [25.4, 1, 5.5], [3.7, 1, 3.8], [-18, 1, 4.2]])) {
    for (let i = 0; i < (mobile ? 22 : 39); i++) {
      const z = center + (random() - .5) * extent * 2;
      const margin = 0.6 + random() ** 1.5 * Math.min(4.9, riverHalfWidth(z) - 0.5);
      const x = riverX(z) + side * (riverHalfWidth(z) - margin);
      if (ground(x, z) > -.13 || (lake && corridorClearance(x,z,.3))) continue;
      const size = .16 + random() ** 1.37 * .39, yaw = random() * tau;
      pads.push([x, waterY + .028, z, size, yaw, olive.clone().lerp(light, random() * .7)]);
      if (i % (mobile ? 7 : 6) === 0) {
        const petals = .17 + random() * .18;
        flowers.push([x + .34, waterY + .048, z + .10, petals, yaw, light]);
      }
    }
  }
  const sedge = new T.Color("#9eae86"), gold = new T.Color("#e0c48c");
  for (const [start, end, samples, cattailChance, reedHeight, warm] of (lake ?
    [[moonLakeZ - 11, moonLakeZ + 11, 174, .72, 1.15, .93], [moonLakeZ + 11, worldEdge.south - 2, 66, .61, 1, .82]] : [
    [-34, -17, 212, .54, .92, .65],
    [-17, 4, 194, .06, .66, .19],
    [4, 29, 318, .26, 1.04, .36],
    [29, 53, 223, .24, .88, .53],
  ])) {
    for (let i = 0; i < Math.round(samples * (mobile ? .58 : 1)); i++) {
      const z = start + random() * (end - start);
      const side = random() > .46 ? 1 : -1;
      const margin = -.17 + random() ** 1.48 * 2.83;
      const x = riverX(z) + side * (riverHalfWidth(z) + margin);
      const cluster = Math.sin(z * .43 + side * 2.1) * Math.cos(z * .22 - side);
      if ((cluster < -.34 && random() > .18) || !clearBank(x, z, side, 1.50) || (lake && corridorClearance(x,z,.55)) ||
        bankDistance(x, z) < -.28) continue;
      const stand = margin < 1.45 && cluster > -.24 && Math.sin(z * .77 - side * 1.2) > -.24 &&
        random() < cattailChance;
      const height = stand ? .90 + random() * .60 : reedHeight * (.46 + random() ** 1.27 * .85);
      (stand ? cattails : reeds).push([x, ground(x, z) - .032, z,
        .51 + random() * .46, random() * tau, sedge.clone().lerp(gold, warm * (.55 + random() * .45)), height]);
    }
  }

  // A low fringe rounds the bay, with tall clumps set beside the wading openings.
  const fringe = rng(394104);
  for (const [side, start, end, tallCenter] of (lake ? [[-1,moonLakeZ+1,moonLakeZ+10,moonLakeZ+5]] : [
    [-1, 7.0, 12.5, 9.9], [-1, 19.6, 28.2, 23.8],
    [1, 6.3, 15.3, 11.0], [1, 20.2, 29.2, 25.1],
  ])) {
    const count = Math.ceil((end - start) * (mobile ? 2.6 : 3.7));
    for (let i = 0; i < count; i++) {
      const z = start + (i + fringe()) * (end - start) / count;
      const margin = .05 + fringe() ** 1.45 * 1.4;
      const x = riverX(z) + side * (riverHalfWidth(z) + margin);
      const y = ground(x, z);
      if (y < waterY - .04 || !clearBank(x, z, side, 1.33) || (lake && corridorClearance(x,z,.45))) continue;
      const tall = Math.abs(z - tallCenter) < .88 && fringe() < .66;
      const height = tall ? .87 + fringe() * .43 : .32 + fringe() * .29;
      (tall ? cattails : reeds).push([x, y - .025, z, .62 + fringe() * .41,
        fringe() * tau, sedge.clone().lerp(gold, fringe() * .39), height]);
    }
  }

  // Low leaves spread on the shallower shelves and leave openings between the reeds.
  const wetLeaf = new T.Color("#b6c6a1"), newLeaf = new T.Color("#e2d7a1");
  const broadleaves = [], marshFlowers = [], caughtLeaves = [];
  const patches = lake ? [[moonLakeZ - 7,-1,3,1.8,true], [moonLakeZ+6,1,4,.8,true]] : [
    [9.9, -1, 1.8, .72, true], [12.1, 1, 2.5, .45, false],
    [16.5, -1, .65, .83, false], [20.2, -1, 1.04, .54, true],
    [22.7, 1, 2.1, .61, false], [25.8, -1, 2.3, .89, true],
    [-12.6, 1, 1.8, .47, false], [-3.9, -1, 1.9, .68, false],
    [-28.1, -1, 1.7, 1.03, true], [-24.0, 1, 2.5, .51, false], [-20.1, -1, 1.55, .94, false],
  ];
  for (const [center, side, spread, offset, flowering] of patches) {
    const scatter = rng(92143 + Math.round(center * 100));
    for (let i = 0; i < (mobile ? 10 : 19); i++) {
      const z = center + (scatter() - scatter()) * spread;
      const x = riverX(z) + side * (riverHalfWidth(z) + offset + (scatter() - .5) * .95);
      const y = ground(x, z);
      const size = .47 + .58 * scatter();
      const yaw = scatter() * tau;
      const tint = wetLeaf.clone().lerp(newLeaf, scatter() * .62);
      if (y < waterY || !clearBank(x, z, side, 1.30)) continue;
      (flowering ? marshFlowers : broadleaves).push([x, y - .012, z, size, yaw, tint]);
    }
  }
  // Small strands of floating leaf litter collect on slow inside edges.
  const amberLeaf = new T.Color("#ddbb83"), dullLeaf = new T.Color("#b09870");
  for (const [center, side, spread] of (lake ? [[moonLakeZ+5,-1,4]] : [[10.6, -1, 2.1], [23.2, -1, 2.7], [24.7, 1, 2.9], [-22.0, 1, 1.8]])) {
    for (let i = 0; i < (mobile ? 11 : 21); i++) {
      const z = center + (random() - random()) * spread;
      const x = riverX(z) + side * (riverHalfWidth(z) - .50 - random() ** 2 * .92);
      if (ground(x, z) > waterY - .045) continue;
      const heading = Math.atan2(riverX(z + .25) - riverX(z - .25), .5);
      caughtLeaves.push([x, waterY + .016, z, .065 + random() * .124, heading + (random() - .5) * 1.8,
        amberLeaf.clone().lerp(dullLeaf, random())]);
    }
  }
  batch("water-lily-pads", padShape(), material(true, true), pads);
  const lotusMesh = batch("water-lily-flowers", blossomShape(), material(true), flowers);
  if (!mobile) loadModels(({ geo }) => {
    if (!lotusMesh || !lotusMesh.parent) return;
    lotusMesh.geometry.dispose();
    lotusMesh.geometry = geo.lotusFlower.clone();
    tracked?.add(lotusMesh.geometry);
    lotusMesh.computeBoundingSphere();
  });
  const reedsPaint = material(false);
  for (const [name, geometry, plants] of [
    ["creek-reed-beds", stalksShape(812723, false), reeds],
    ["creek-cattails", stalksShape(348193, true), cattails],
    ["creek-broadleaves", bankHerbShape(17265, false), broadleaves],
    ["creek-marsh-flowers", bankHerbShape(2983, true), marshFlowers],
  ]) {
    tracked?.add(geometry);
    const stands = new Map();
    for (const plant of plants) {
      const edge = Math.floor(plant[2] / 40);
      if (!stands.has(edge)) stands.set(edge, []);
      stands.get(edge).push(plant);
    }
    for (const placements of stands.values()) batch(name, geometry, reedsPaint, placements);
  }
  batch("creek-leaf-litter", fallenLeafShape(), material(true), caughtLeaves);
  return (time) => { clock.value = calm.matches ? 0 : time; };
}
