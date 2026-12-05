import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { matte, sculpture, turned } from "./sculpt-kit.js";

export const TRAVELER_STANDING_EYE_HEIGHT = 1.65;
export const TRAVELER_SITTING_EYE_HEIGHT = 0.93;
export const TRAVELER_HOOD_TOP_HEIGHT = 1.78;

export const TRAVELER_BUDGETS = Object.freeze({
  standard: Object.freeze({ maxDrawCalls: 8, maxTriangles: 6600 }),
  performance: Object.freeze({ maxDrawCalls: 5, maxTriangles: 3500 }),
});

export const TRAVELER_PALETTES = Object.freeze({
  pine: Object.freeze({
    id: "pine",
    label: "松烟青",
    cloak: 0x4b635b,
    accent: 0xe6dac5,
    gold: 0xc9a86a,
    charm: 0x9fc2a8,
    sleeve: 0x555250,
    wood: 0x6e4a31,
    boots: 0x5d4a3d,
    lantern: 0xfce4b4,
    lanternGlow: 0xffc672,
    chime: 0xfff0c8,
  }),
  dusk: Object.freeze({
    id: "dusk",
    label: "暮山紫",
    cloak: 0x5c5070,
    accent: 0xe7e3ec,
    gold: 0xd4b375,
    charm: 0xc98b88,
    sleeve: 0x4f4b56,
    wood: 0x644334,
    boots: 0x4c404a,
    lantern: 0xfce4bc,
    lanternGlow: 0xffc785,
    chime: 0xf1e7ff,
  }),
  tea: Object.freeze({
    id: "tea",
    label: "茶白",
    cloak: 0xd5ccb9,
    accent: 0x566c5c,
    gold: 0xc29e5a,
    charm: 0x8bb39a,
    sleeve: 0x645e56,
    wood: 0x705038,
    boots: 0x5a4c40,
    lantern: 0xfce5b8,
    lanternGlow: 0xffcc7c,
    chime: 0xf9f1d6,
  }),
  amber: Object.freeze({
    id: "amber",
    label: "琥珀赭",
    cloak: 0x99583c,
    accent: 0xefe1ca,
    gold: 0xd9b66c,
    charm: 0x8cb8a2,
    sleeve: 0x5a4f4a,
    wood: 0x61402c,
    boots: 0x513c32,
    lantern: 0xfce6ba,
    lanternGlow: 0xffc46b,
    chime: 0xffe8c2,
  }),
  moonlake: Object.freeze({
    id: "moonlake",
    label: "月湖蓝",
    cloak: 0x47657d,
    accent: 0xe6edf2,
    gold: 0xd2b172,
    charm: 0x96c4be,
    sleeve: 0x4c545c,
    wood: 0x5f4332,
    boots: 0x434a52,
    lantern: 0xfae7c2,
    lanternGlow: 0xffd188,
    chime: 0xdff1ff,
  }),
  maple: Object.freeze({
    id: "maple",
    label: "枯叶棕",
    cloak: 0x70523c,
    accent: 0xebe0ca,
    gold: 0xd4ad66,
    charm: 0x9bb59c,
    sleeve: 0x544b45,
    wood: 0x5d3e2b,
    boots: 0x4a3930,
    lantern: 0xfbe2b2,
    lanternGlow: 0xffc26f,
    chime: 0xffe9c8,
  }),
});

export const TRAVELER_PALETTE_IDS = Object.freeze(Object.keys(TRAVELER_PALETTES));
export const TRAVELER_TRIM_COUNT = 3;

// Zone codes stored in UV.x for single-draw-call multi-material shading:
// 0.08 = outer cloak / hood with woven linen + gold cloud-wave hem embroidery
// 0.22 = plain primary fabric (capelet / hood body without hem embroidery)
// 0.36 = cream/accent fabric (scarf, inner tunic, hood lining)
// 0.50 = charcoal-grey sleeves, hands, lantern trousers
// 0.64 = warm brown leather belt / cord
// 0.78 = antique gold trim / embroidery / clasp
// 0.89 = celadon jade bead / bi-disc / charm
// 0.97 = un-tinted face shadow & glowing amber eyes (driven by vertex color)
const ZONE_CLOAK_HEM = 0.08;
const ZONE_PRIMARY = 0.22;
const ZONE_ACCENT = 0.36;
const ZONE_SLEEVE = 0.50;
const ZONE_LEATHER = 0.64;
const ZONE_GOLD = 0.78;
const ZONE_CHARM = 0.89;
const ZONE_FACE = 0.95;
const ZONE_EYE = 0.99;

function hashString(input) {
  const str = String(input ?? "");
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function paletteForPlayerId(playerId) {
  const idx = hashString(playerId) % TRAVELER_PALETTE_IDS.length;
  return TRAVELER_PALETTE_IDS[idx];
}

export function trimForPlayerId(playerId) {
  const idx = hashString("trim:" + String(playerId ?? "")) % TRAVELER_TRIM_COUNT;
  return idx;
}

function normalizePaletteId(palette, playerId) {
  if (typeof palette === "string" && Object.hasOwn(TRAVELER_PALETTES, palette)) return palette;
  if (playerId !== undefined && playerId !== null && String(playerId).length > 0) {
    return paletteForPlayerId(playerId);
  }
  return "pine";
}

function normalizeTrimStyle(trimStyle, playerId) {
  if (Number.isInteger(trimStyle) && trimStyle >= 0) return trimStyle % TRAVELER_TRIM_COUNT;
  if (playerId !== undefined && playerId !== null && String(playerId).length > 0) {
    return trimForPlayerId(playerId);
  }
  return 0;
}

function normalizeTier(tier) {
  return tier === "performance" ? "performance" : "standard";
}

function tintGeometry(geometry, rMul, gMul, bMul, shade = 0.10) {
  sculpture(geometry, shade);
  const colorAttr = geometry.attributes.color;
  for (let i = 0; i < colorAttr.count; i++) {
    colorAttr.setXYZ(
      i,
      colorAttr.getX(i) * rMul,
      colorAttr.getY(i) * gMul,
      colorAttr.getZ(i) * bMul,
    );
  }
  colorAttr.needsUpdate = true;
  return geometry;
}

function tagZone(geometry, zone) {
  const pos = geometry.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    uvs[i * 2] = zone;
    uvs[i * 2 + 1] = y + Math.atan2(x, -z) * 0.01;
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uvs, 2));
  return geometry;
}

function placeGeometry(geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Matrix4();
  const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, "YXZ"));
  m.compose(new T.Vector3(x, y, z), q, new T.Vector3(sx, sy, sz));
  geometry.applyMatrix4(m);
  return geometry;
}

function mergeNormalized(geometries) {
  const prepared = geometries.map(g => {
    const nonIndexed = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIndexed.attributes.normal) nonIndexed.computeVertexNormals();
    if (!nonIndexed.attributes.color) tintGeometry(nonIndexed, 1, 1, 1, 0.08);
    if (!nonIndexed.attributes.uv) tagZone(nonIndexed, ZONE_PRIMARY);
    return nonIndexed;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  for (const g of geometries) g.dispose();
  if (!merged) throw new Error("Failed to merge traveler avatar geometries");
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

// Build a lathe/surface of revolution over a custom angular arc (phiStart..phiStart+phiLength)
// so we can sculpt genuine open-front coats and split shoulder capelets!
function openTurned(profile, radialSegs, phiStart, phiLength, deform = null) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const rows = profile.length;
  for (let j = 0; j < rows; j++) {
    const [r0, y0] = profile[j];
    const v = j / (rows - 1);
    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const phi = phiStart + u * phiLength; // 0 = front (-Z), +PI/2 = right (+X), PI = back (+Z)
      let x = Math.sin(phi) * r0;
      let y = y0;
      let z = -Math.cos(phi) * r0;
      if (deform) {
        const out = deform(x, y, z, phi, u, v);
        x = out[0];
        y = out[1];
        z = out[2];
      }
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const stride = radialSegs + 1;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * stride + i;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Flat-tapered cloth ribbon along a 3D curve (for back scarf tails and belt ends).
function buildRibbonGeometry(points, widthStart, widthEnd, steps, zone = ZONE_ACCENT, shade = 0.08) {
  const curve = new T.CatmullRomCurve3(points);
  const sampled = curve.getSpacedPoints(steps);
  const positions = [];
  const uvs = [];
  const indices = [];
  const tangent = new T.Vector3();
  const side = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  const forward = new T.Vector3(0, 0, 1);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = sampled[i];
    curve.getTangent(t, tangent);
    side.crossVectors(tangent, Math.abs(tangent.y) > 0.92 ? forward : up).normalize();
    const halfW = (widthStart + (widthEnd - widthStart) * t) * 0.5;
    const ridge = 0.008;
    positions.push(
      pt.x - side.x * halfW, pt.y - side.y * halfW, pt.z - side.z * halfW,
      pt.x, pt.y + ridge, pt.z + ridge,
      pt.x + side.x * halfW, pt.y + side.y * halfW, pt.z + side.z * halfW,
    );
    uvs.push(zone, t, zone, t, zone, t);
    if (i < steps) {
      const a = i * 3;
      const b = a + 3;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  tintGeometry(geo, 1.0, 0.99, 0.97, shade);
  return geo;
}

// Shared procedural woven-linen bump texture (works in both browser & headless Node).
let sharedFabricBump = null;
function getFabricBumpTexture() {
  if (sharedFabricBump) return sharedFabricBump;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = (x & 1) ? 0.65 : 0.35;
      const weft = (y & 1) ? 0.65 : 0.35;
      const cross = ((x + y) & 1) ? 0.55 : 0.45;
      const slub = (((x * 41 + y * 97) ^ (x * 17)) & 15) / 15;
      const v = Math.round(128 + (warp * 0.34 + weft * 0.34 + cross * 0.18 + slub * 0.14 - 0.5) * 155);
      const idx = (y * size + x) * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = Math.max(0, Math.min(255, v));
      data[idx + 3] = 255;
    }
  }
  const tex = new T.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  sharedFabricBump = tex;
  return tex;
}

function createGarmentMaterial(palette, isHood = false) {
  const uniforms = {
    uUnlitMix: { value: 0 },
    uLowerOnly: { value: 0 },
    uPrimaryColor: { value: new T.Color(palette.cloak) },
    uAccentColor: { value: new T.Color(palette.accent) },
    uGoldColor: { value: new T.Color(palette.gold) },
    uCharmColor: { value: new T.Color(palette.charm) },
    uSleeveColor: { value: new T.Color(palette.sleeve) },
    uLeatherColor: { value: new T.Color(palette.wood) },
  };
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.03,
    vertexColors: true,
    bumpMap: getFabricBumpTexture(),
    bumpScale: 0.014,
    side: T.DoubleSide,
  });
  mat.userData.travelerUniforms = uniforms;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGarmentUv;\nvarying vec3 vLocalPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGarmentUv = uv;\nvLocalPos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uPrimaryColor;
        uniform float uUnlitMix;
        uniform float uLowerOnly;
        uniform vec3 uAccentColor;
        uniform vec3 uGoldColor;
        uniform vec3 uCharmColor;
        uniform vec3 uSleeveColor;
        uniform vec3 uLeatherColor;
        varying vec2 vGarmentUv;
        varying vec3 vLocalPos;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float zone = vGarmentUv.x;
        // Keep the full solid robe + wrapped scarf intact in first-person-lower (no mid-body discard hole);
        // only clip the very back/top cap above the collar if ever near the eye plane.
        if (uLowerOnly > 0.5 && vLocalPos.y > 1.38) discard;
        vec3 zoneCol = uPrimaryColor;
        float embGold = 0.0;
        float weave = 0.94 + 0.06 * sin(vLocalPos.x * 110.0 + vLocalPos.z * 110.0) * sin(vLocalPos.y * 118.0);
        if (zone > 0.93) {
          zoneCol = vec3(1.0);
        } else if (zone > 0.84) {
          zoneCol = uCharmColor;
        } else if (zone > 0.71) {
          zoneCol = uGoldColor;
        } else if (zone > 0.57) {
          zoneCol = uLeatherColor;
        } else if (zone > 0.43) {
          zoneCol = uSleeveColor * weave;
        } else if (zone > 0.29) {
          zoneCol = uAccentColor * (0.97 + 0.03 * weave);
        } else {
          // Primary woven linen fabric with subtle vertical shade gradient
          float hemGrad = mix(0.88, 1.05, smoothstep(0.18, 1.15, vLocalPos.y));
          zoneCol = uPrimaryColor * weave * hemGrad;
          if (zone < 0.15) {
            // Procedural golden cloud & sea-wave embroidery along lower cloak hem (y in 0.20..0.48)
            float h = vLocalPos.y - 0.20;
            float ang = atan(vLocalPos.x, -vLocalPos.z);
            // Thin double gold border along bottom hem
            float hemLine1 = smoothstep(0.009, 0.002, abs(h - 0.018));
            float hemLine2 = smoothstep(0.006, 0.001, abs(h - 0.036));
            // Layered undulating sea-wave lines (海浪纹)
            float wave1 = 0.072 + 0.024 * sin(ang * 5.0 + 0.3) + 0.012 * cos(ang * 10.0);
            float wave2 = 0.105 + 0.022 * sin(ang * 5.0 + 1.6) + 0.010 * sin(ang * 11.0);
            float wave3 = 0.136 + 0.018 * cos(ang * 5.0 - 0.7);
            float wMask = step(0.036, h) * step(h, 0.22);
            float wLine = wMask * max(
              smoothstep(0.007, 0.0015, abs(h - wave1)),
              max(smoothstep(0.006, 0.0015, abs(h - wave2)),
                  smoothstep(0.0055, 0.0015, abs(h - wave3)))
            );
            // Stylized auspicious cloud lobes (祥云纹) above the waves at 4 symmetric positions
            float cell = mod(ang + 3.14159265, 1.5707963) - 0.7853981;
            vec2 cp = vec2(cell * 0.36, h - 0.195);
            float c1 = abs(length(cp - vec2(0.0, 0.018)) - 0.036);
            float c2 = abs(length(cp - vec2(-0.042, -0.006)) - 0.026);
            float c3 = abs(length(cp - vec2(0.042, -0.006)) - 0.026);
            float cloudRing = min(c1, min(c2, c3));
            float cloud = smoothstep(0.0065, 0.0015, cloudRing) * smoothstep(-0.022, -0.008, cp.y);
            // Vertical front slit gold trim border
            float frontEdge = smoothstep(0.042, 0.008, abs(abs(ang) - 0.34)) * step(0.015, h) * step(h, 0.96);
            embGold = clamp(max(max(hemLine1, hemLine2 * 0.8), max(max(wLine * 0.85, cloud * 0.9), frontEdge * 0.85)), 0.0, 1.0);
            zoneCol = mix(zoneCol, uGoldColor * 1.08, embGold * 0.92);
          }
        }
        vec3 silhouette = vec3(0.23, 0.29, 0.36) * (0.94 + weave * 0.06);
        diffuseColor.rgb *= mix(zoneCol, silhouette, uUnlitMix * (1.0 - step(0.975, zone)));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (vGarmentUv.x > 0.975) {
          totalEmissiveRadiance += vec3(1.15, 0.68, 0.18);
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        if (vGarmentUv.x > 0.71 && vGarmentUv.x <= 0.93) {
          roughnessFactor *= 0.48;
        } else if (vGarmentUv.x > 0.93) {
          roughnessFactor = 0.96;
        }`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        if (vGarmentUv.x > 0.71 && vGarmentUv.x <= 0.84) {
          metalnessFactor = 0.42;
        }`,
      );
  };
  return mat;
}

function buildCloakGeometry(tier, trimStyle) {
  const perf = tier === "performance";
  const radial = perf ? 14 : 24;

  // All cloak coordinates are in cloakMesh local space (mounted at y = 0.14 -> world y = local + 0.14).
  // Reference proportions (total standing height ~1.78m):
  // - Boots: world 0.00 .. 0.24
  // - Puffed lantern trousers: local 0.08 .. 0.40 (world 0.22 .. 0.54)
  // - Open-front A-line cloak: local 0.20 .. 1.24 (world 0.34 .. 1.38)
  // - Cream inner tunic: local 0.36 .. 1.24 (world 0.50 .. 1.38)
  // - Split shoulder capelet: local 0.92 .. 1.26 (world 1.06 .. 1.40)
  // - Double-wrapped cream neck scarf: local 1.21 .. 1.35 (world 1.35 .. 1.49)

  // 1) Open-front A-line outer cloak (phi from +0.34 to 2*PI - 0.34 -> crisp wide V/parallel front opening!).
  const openHalf = 0.33;
  const cloakProfile = [
    [0.37, 0.20],
    [0.34, 0.36],
    [0.295, 0.58],
    [0.255, 0.82],
    [0.232, 1.04],
    [0.205, 1.18],
    [0.155, 1.25],
  ];
  const cloakGeo = openTurned(
    cloakProfile,
    radial,
    openHalf,
    Math.PI * 2 - openHalf * 2,
    (x, y, z, phi, u, v) => {
      const hemFactor = 1 - v;
      // Soft vertical cloth pleats flaring gently toward the knee-length hem
      const pleat = hemFactor * (0.015 * Math.sin(phi * 7 + 0.5) + 0.009 * Math.cos(phi * 11 - 0.4));
      const r = Math.hypot(x, z);
      const s = r > 0.001 ? (r + pleat) / r : 1;
      // Slight gentle curve up at front opening corners + back sweep
      const frontCorner = Math.exp(-Math.pow(Math.min(u, 1 - u) / 0.12, 2));
      const yOut = y + hemFactor * (frontCorner * 0.018 + Math.sin(phi * 5) * 0.006);
      const zOut = z * s * (z > 0 ? 1.06 : 1.0);
      return [x * s, yOut, zOut];
    },
  );
  tintGeometry(cloakGeo, 0.99, 0.99, 1.0, 0.12);
  tagZone(cloakGeo, ZONE_CLOAK_HEM);

  // 2) Split shoulder capelet (短披肩) with rounded front opening & fine gold bottom edge.
  const capeHalf = 0.26;
  const capeProfile = [
    [0.345, 0.91],
    [0.325, 1.02],
    [0.265, 1.14],
    [0.185, 1.23],
    [0.145, 1.27],
  ];
  const capeGeo = openTurned(
    capeProfile,
    perf ? 12 : 20,
    capeHalf,
    Math.PI * 2 - capeHalf * 2,
    (x, y, z, phi, u, v) => {
      const low = 1 - v;
      // Rounded front-bottom corners like the reference turnaround
      const frontRound = Math.exp(-Math.pow(Math.min(u, 1 - u) / 0.14, 2));
      const backDrop = z > 0 ? 0.035 : 0.0;
      const yOut = y + low * (frontRound * 0.048 - backDrop);
      return [x * (1 + low * 0.03), yOut, z * (1 + low * 0.04)];
    },
  );
  tintGeometry(capeGeo, 1.04, 1.04, 1.03, 0.11);
  tagZone(capeGeo, ZONE_PRIMARY);

  // Fine gold double-stitch trim piping along the bottom edge of the shoulder capelet
  const capeRimPts = [];
  const rimSegs = perf ? 10 : 18;
  for (let i = 0; i <= rimSegs; i++) {
    const u = i / rimSegs;
    const phi = capeHalf + u * (Math.PI * 2 - capeHalf * 2);
    const frontRound = Math.exp(-Math.pow(Math.min(u, 1 - u) / 0.14, 2));
    const backDrop = -Math.cos(phi) > 0 ? 0.035 : 0.0;
    const rad = 0.356;
    capeRimPts.push(new T.Vector3(Math.sin(phi) * rad, 0.912 + frontRound * 0.048 - backDrop, -Math.cos(phi) * rad * 1.02));
  }
  const capeRim = new T.TubeGeometry(new T.CatmullRomCurve3(capeRimPts, false), rimSegs * 2, 0.007, 4, false);
  tintGeometry(capeRim, 1.05, 1.0, 0.92, 0.05);
  tagZone(capeRim, ZONE_GOLD);

  // 3) Cream/beige cross-collar inner tunic (素白交领内衫) visible through the open cloak front.
  const tunicProfile = [
    [0.215, 0.41],
    [0.205, 0.62],
    [0.195, 0.80],
    [0.205, 1.02],
    [0.185, 1.18],
    [0.142, 1.25],
  ];
  const tunic = turned(tunicProfile, perf ? 10 : 16);
  tintGeometry(tunic, 0.99, 0.98, 0.96, 0.10);
  tagZone(tunic, ZONE_ACCENT);

  // Subtle cross-collar V-seam on the inner tunic chest
  const vSeamL = new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(-0.065, 1.21, -0.155),
    new T.Vector3(0.01, 1.06, -0.202),
    new T.Vector3(0.055, 0.86, -0.200),
  ]), 6, 0.006, 4, false);
  tintGeometry(vSeamL, 0.82, 0.78, 0.72, 0.06);
  tagZone(vSeamL, ZONE_ACCENT);

  // 4) Brown leather waist belt (棕褐束腰带) tied around the inner tunic + hanging tail.
  const belt = placeGeometry(new T.TorusGeometry(0.198, 0.020, 5, perf ? 10 : 16), 0, 0.80, -0.005, Math.PI / 2, 0, 0, 1.0, 1.02, 1.15);
  tintGeometry(belt, 1.0, 0.98, 0.95, 0.09);
  tagZone(belt, ZONE_LEATHER);

  const beltKnot = placeGeometry(new T.SphereGeometry(0.024, 6, 5), 0.055, 0.80, -0.208, 0, 0, 0, 1.1, 0.9, 0.8);
  tintGeometry(beltKnot, 0.94, 0.90, 0.86, 0.08);
  tagZone(beltKnot, ZONE_LEATHER);

  const beltTail = buildRibbonGeometry([
    new T.Vector3(0.055, 0.79, -0.214),
    new T.Vector3(0.060, 0.67, -0.218),
    new T.Vector3(0.058, 0.55, -0.222),
  ], 0.022, 0.020, 4, ZONE_LEATHER, 0.08);

  // 5) Chest celadon jade bi-disc necklace (胸前青玉璧挂坠) on brown V-cord — signature focal point!
  const neckCord = new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(-0.068, 1.22, -0.155),
    new T.Vector3(0.0, 1.065, -0.215),
    new T.Vector3(0.068, 1.22, -0.155),
  ]), perf ? 6 : 10, 0.0055, 4, false);
  tintGeometry(neckCord, 0.92, 0.88, 0.84, 0.06);
  tagZone(neckCord, ZONE_LEATHER);

  const chestParts = [neckCord];
  if (trimStyle === 0) {
    // Classic carved celadon jade bi-disc (青玉璧) matching reference
    const jadeBi = placeGeometry(new T.TorusGeometry(0.036, 0.015, 7, 14), 0.0, 1.03, -0.222, 0.08, 0, 0);
    tintGeometry(jadeBi, 1.04, 1.06, 1.02, 0.06);
    tagZone(jadeBi, ZONE_CHARM);
    chestParts.push(jadeBi);
  } else if (trimStyle === 1) {
    // Jade bi-disc + golden twin knots
    const jadeBi = placeGeometry(new T.TorusGeometry(0.032, 0.013, 6, 12), 0.0, 1.025, -0.222, 0.08, 0, 0);
    const beadTop = placeGeometry(new T.SphereGeometry(0.014, 6, 5), 0.0, 1.072, -0.218);
    tintGeometry(jadeBi, 1.04, 1.06, 1.02, 0.06);
    tintGeometry(beadTop, 1.05, 1.02, 0.94, 0.05);
    tagZone(jadeBi, ZONE_CHARM);
    tagZone(beadTop, ZONE_GOLD);
    chestParts.push(jadeBi, beadTop);
  } else {
    // Carved jade gourd charm (青玉小葫芦)
    const gTop = placeGeometry(new T.SphereGeometry(0.020, 7, 5), 0.0, 1.052, -0.222);
    const gBot = placeGeometry(new T.SphereGeometry(0.029, 7, 5), 0.0, 1.012, -0.222);
    tintGeometry(gTop, 1.04, 1.06, 1.02, 0.06);
    tintGeometry(gBot, 1.04, 1.06, 1.02, 0.06);
    tagZone(gTop, ZONE_CHARM);
    tagZone(gBot, ZONE_CHARM);
    chestParts.push(gTop, gBot);
  }

  // 6) Cozy double-wrapped cream neck scarf (双圈暖白围巾) bridging hood & shoulder capelet!
  const scarfCoilBot = placeGeometry(
    new T.TorusGeometry(0.158, 0.044, perf ? 5 : 8, perf ? 12 : 20),
    0, 1.255, 0.002, Math.PI / 2 + 0.07, 0.05, 0, 1.04, 1.08, 0.82,
  );
  const scarfCoilTop = placeGeometry(
    new T.TorusGeometry(0.148, 0.042, perf ? 5 : 8, perf ? 12 : 20),
    0, 1.312, -0.004, Math.PI / 2 - 0.06, -0.04, 0, 1.02, 1.06, 0.80,
  );
  tintGeometry(scarfCoilBot, 0.96, 0.95, 0.93, 0.09);
  tintGeometry(scarfCoilTop, 1.03, 1.02, 1.0, 0.08);
  tagZone(scarfCoilBot, ZONE_ACCENT);
  tagZone(scarfCoilTop, ZONE_ACCENT);

  // 7) Puffed charcoal-grey lantern trousers (灯笼束脚裤) visible between cloak hem & boots!
  const legParts = [];
  const trouserProfile = [
    [0.058, 0.07],
    [0.105, 0.14],
    [0.118, 0.25],
    [0.108, 0.39],
    [0.088, 0.48],
  ];
  for (const side of [-1, 1]) {
    const leg = placeGeometry(turned(trouserProfile, perf ? 8 : 12), side * 0.105, 0, -0.01);
    tintGeometry(leg, 0.96, 0.95, 0.96, 0.12);
    tagZone(leg, ZONE_SLEEVE);
    legParts.push(leg);
  }

  // 8) Tapered charcoal-grey sleeves + gold wrist cuffs + dark gloved hands (双臂与袖口)!
  const armParts = [];
  for (const side of [-1, 1]) {
    // Left arm relaxes downward; right arm angles slightly forward to hold the lantern staff.
    const isRight = side > 0;
    const shoulder = new T.Vector3(side * 0.23, 1.06, -0.01);
    const elbow = new T.Vector3(side * 0.295, 0.85, isRight ? -0.05 : 0.01);
    const wrist = new T.Vector3(side * 0.345, 0.67, isRight ? -0.10 : -0.02);
    const sleeveCurve = new T.CatmullRomCurve3([shoulder, elbow, wrist]);
    const sleeve = new T.TubeGeometry(sleeveCurve, perf ? 5 : 8, 0.054, perf ? 6 : 9, false);
    tintGeometry(sleeve, 0.95, 0.94, 0.95, 0.11);
    tagZone(sleeve, ZONE_SLEEVE);

    // Fine gold cuff trim ring at wrist
    const cuff = placeGeometry(
      new T.TorusGeometry(0.052, 0.008, 4, perf ? 6 : 10),
      wrist.x, wrist.y, wrist.z, Math.PI / 2, 0, side * 0.22,
    );
    tintGeometry(cuff, 1.04, 1.0, 0.92, 0.05);
    tagZone(cuff, ZONE_GOLD);

    // Stylized dark gloved hand
    const palm = placeGeometry(
      new T.SphereGeometry(0.044, perf ? 5 : 8, perf ? 4 : 6),
      wrist.x + side * 0.014, wrist.y - 0.068, wrist.z - (isRight ? 0.015 : 0.0),
      0, 0, side * 0.12, 0.82, 1.38, 0.68,
    );
    tintGeometry(palm, 0.68, 0.67, 0.69, 0.08);
    tagZone(palm, ZONE_SLEEVE);

    armParts.push(sleeve, cuff, palm);
  }

  const parts = [
    cloakGeo, capeGeo, capeRim, tunic, vSeamL,
    belt, beltKnot, beltTail,
    scarfCoilBot, scarfCoilTop,
    ...chestParts, ...legParts, ...armParts,
  ];

  // Performance tier folds the back scarf ribbons into the cloak mesh to keep draw calls <= 5.
  if (perf) {
    parts.push(buildScarfGeometry(true, true));
  }

  return mergeNormalized(parts);
}

function buildHoodGeometry(tier) {
  const perf = tier === "performance";
  const segs = perf ? 12 : 20;
  const rings = perf ? 8 : 14;

  // Hood pivot sits at y = 1.44 (standing).
  // Eyes at local y = +0.21 (-> world 1.65m), pointed hood peak at local y = +0.34 (-> world 1.78m).
  // Matches the reference turnaround: pointed arched cowl, cream inner lining, deep charcoal face,
  // warm glowing upturned crescent eyes, and gathered back tail tied with a celadon jade bead!
  // Open-front pointed arched cowl hood (skip triangles inside the front face aperture
  // so you look cleanly INTO the shadowed hood at the dark face & glowing ^ ^ eyes!).
  const rawHood = new T.SphereGeometry(0.195, segs, rings);
  const pos = rawHood.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y > 0.03) {
      const top = Math.min(1, (y - 0.03) / 0.165);
      x *= 1.0 - top * 0.28;
      y += top * top * 0.045;
    }
    if (y < 0.03) {
      const low = Math.min(1, (0.03 - y) / 0.22);
      x *= 1.0 + low * 0.16;
      z *= 1.0 + low * 0.06;
    }
    if (z > 0) {
      z *= 1.30;
      const lowerBack = Math.max(0, 1 - Math.abs(y + 0.05) / 0.20);
      z += lowerBack * 0.035;
    }
    if (z < -0.04) {
      z -= 0.032 * Math.max(0, 1 - Math.abs(y - 0.05) / 0.18);
    }
    pos.setXYZ(i, x, y * 1.02 + 0.155, z + 0.015);
  }
  const srcIdx = rawHood.index.array;
  const keptIdx = [];
  for (let t = 0; t < srcIdx.length; t += 3) {
    const a = srcIdx[t], b = srcIdx[t + 1], c = srcIdx[t + 2];
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const topPinch = Math.max(0, (cy - 0.185) / 0.17);
    const rx = 0.145 * (1 - topPinch * 0.36);
    const inFrontOpening = cz < -0.115 && (cx / rx) ** 2 + ((cy - 0.185) / 0.165) ** 2 < 1.0;
    if (!inFrontOpening) keptIdx.push(a, b, c);
  }
  rawHood.setIndex(keptIdx);
  rawHood.computeVertexNormals();
  const hoodShell = rawHood;
  tintGeometry(hoodShell, 1.02, 1.02, 1.01, 0.12);
  tagZone(hoodShell, ZONE_PRIMARY);

  // Pointed arched cream inner hood brim lining framing the face opening
  const brimPts = [];
  const brimSegs = perf ? 12 : 20;
  for (let i = 0; i < brimSegs; i++) {
    const a = (i / brimSegs) * Math.PI * 2; // 0 = top, PI = chin
    const topPinch = Math.pow(Math.max(0, Math.cos(a)), 2.2);
    const rx = 0.148 * (1 - topPinch * 0.36);
    const ry = 0.168 + topPinch * 0.025;
    const bx = Math.sin(a) * rx;
    const by = 0.185 + Math.cos(a) * ry;
    const bz = -0.135 - Math.max(0, Math.cos(a)) * 0.032 + Math.abs(Math.sin(a)) * 0.012;
    brimPts.push(new T.Vector3(bx, by, bz));
  }
  const brimCurve = new T.CatmullRomCurve3(brimPts, true);
  const brim = new T.TubeGeometry(brimCurve, brimSegs * 2, 0.021, perf ? 5 : 7, true);
  tintGeometry(brim, 1.0, 0.99, 0.96, 0.08);
  tagZone(brim, ZONE_ACCENT);

  // Deep matte charcoal-black interior face sphere (matches reference's cozy dark face)
  const face = placeGeometry(new T.SphereGeometry(0.128, perf ? 8 : 14, perf ? 6 : 10), 0, 0.185, -0.048, 0, 0, 0, 0.92, 1.02, 0.88);
  tintGeometry(face, 0.045, 0.040, 0.046, 0.01);
  tagZone(face, ZONE_FACE);

  // Two adorable upturned glowing warm-amber crescent eyes (^ ^) at local y = 0.21 (world 1.65m)!
  const eyeParts = [];
  for (const side of [-1, 1]) {
    const cx = side * 0.044;
    const eyeCurve = new T.CatmullRomCurve3([
      new T.Vector3(cx - 0.019, 0.195, -0.155),
      new T.Vector3(cx, 0.214, -0.162),
      new T.Vector3(cx + 0.019, 0.195, -0.155),
    ]);
    const eye = new T.TubeGeometry(eyeCurve, 6, 0.008, 5, false);
    tintGeometry(eye, 1.0, 0.85, 0.42, 0.01);
    tagZone(eye, ZONE_EYE);
    eyeParts.push(eye);
  }

  // Back gathered hood tail tied with a round celadon-jade bead (matches side & back views!)
  const jadeBead = placeGeometry(new T.SphereGeometry(0.034, perf ? 6 : 10, perf ? 5 : 8), 0, 0.032, 0.245);
  tintGeometry(jadeBead, 1.04, 1.06, 1.02, 0.06);
  tagZone(jadeBead, ZONE_CHARM);

  const hoodTip = placeGeometry(new T.ConeGeometry(0.032, 0.082, perf ? 6 : 8), 0, -0.020, 0.258, 0.18, 0, 0);
  tintGeometry(hoodTip, 0.94, 0.94, 0.95, 0.10);
  tagZone(hoodTip, ZONE_PRIMARY);

  return mergeNormalized([hoodShell, brim, face, ...eyeParts, jadeBead, hoodTip]);
}

function buildScarfGeometry(perf, bakedIntoCloak = false) {
  // Back view signature: two short, crisp-angled cream ribbon tails (八字形双垂带)
  // emerging cleanly from beneath the celadon jade bead at the back collar (+Z).
  const yOffset = bakedIntoCloak ? 1.24 : 0;
  const zOffset = bakedIntoCloak ? 0.17 : 0;
  const tailL = buildRibbonGeometry([
    new T.Vector3(-0.018, yOffset, zOffset),
    new T.Vector3(-0.055, yOffset - 0.13, zOffset + 0.055),
    new T.Vector3(-0.082, yOffset - 0.26, zOffset + 0.082),
  ], 0.058, 0.078, perf ? 4 : 8, ZONE_ACCENT, 0.08);

  const tailR = buildRibbonGeometry([
    new T.Vector3(0.018, yOffset, zOffset),
    new T.Vector3(0.055, yOffset - 0.13, zOffset + 0.055),
    new T.Vector3(0.082, yOffset - 0.26, zOffset + 0.082),
  ], 0.058, 0.078, perf ? 4 : 8, ZONE_ACCENT, 0.08);

  return mergeNormalized([tailL, tailR]);
}

function buildBootGeometry(tier) {
  const perf = tier === "performance";
  // Detailed brown leather traveler boot with thick sole rim, rounded toe, and ankle cuff.
  const foot = placeGeometry(new T.SphereGeometry(0.068, perf ? 6 : 10, perf ? 5 : 8), 0, 0.055, -0.025, 0, 0, 0, 0.84, 0.72, 1.44);
  const sole = placeGeometry(new T.CylinderGeometry(0.060, 0.063, 0.024, perf ? 6 : 10), 0, 0.012, -0.020, 0, 0, 0, 0.92, 1.0, 1.54);
  const shaft = placeGeometry(new T.CylinderGeometry(0.054, 0.052, 0.16, perf ? 6 : 10), 0, 0.145, 0.012);
  const cuff = placeGeometry(new T.TorusGeometry(0.056, 0.012, 4, perf ? 6 : 10), 0, 0.220, 0.012, Math.PI / 2, 0, 0);
  tintGeometry(foot, 0.96, 0.94, 0.92, 0.10);
  tintGeometry(sole, 0.72, 0.68, 0.65, 0.08);
  tintGeometry(shaft, 1.0, 0.98, 0.96, 0.10);
  tintGeometry(cuff, 0.88, 0.84, 0.80, 0.08);
  return mergeNormalized([foot, sole, shaft, cuff]);
}

function buildStaffGeometry(tier, includeFrame = false) {
  const perf = tier === "performance";
  // Reference lantern handle: graceful curved wooden C-arc sweeping upward & forward
  // from the right hand to a bronze hanging hook at (0.08, -0.06, -0.33).
  const rodCurve = new T.CatmullRomCurve3([
    new T.Vector3(0.01, -0.44, -0.05),
    new T.Vector3(0.045, -0.22, -0.10),
    new T.Vector3(0.075, 0.02, -0.19),
    new T.Vector3(0.082, 0.08, -0.29),
    new T.Vector3(0.08, 0.03, -0.335),
  ]);
  const rod = new T.TubeGeometry(rodCurve, perf ? 8 : 16, 0.016, perf ? 5 : 7, false);
  tintGeometry(rod, 1.04, 0.96, 0.88, 0.11);

  // Bronze suspension ring at the arc tip
  const hookRing = placeGeometry(new T.TorusGeometry(0.018, 0.005, 4, 8), 0.08, 0.005, -0.33, 0, Math.PI / 2, 0);
  tintGeometry(hookRing, 1.45, 1.24, 0.82, 0.05);

  const parts = [rod, hookRing];
  if (includeFrame) {
    parts.push(buildLanternFrameGeometry(tier, 0.08, -0.06, -0.33));
  }
  return mergeNormalized(parts);
}

function buildLanternFrameGeometry(tier, ox = 0, oy = 0, oz = 0) {
  const perf = tier === "performance";
  const sides = 6; // Hexagonal classical palace lantern matching reference

  // Top hanging ring & tiered pagoda finial cap
  const topRing = placeGeometry(new T.TorusGeometry(0.016, 0.005, 4, 8), ox, oy + 0.034, oz);
  const capProfile = [
    [0.0, 0.016],
    [0.024, 0.012],
    [0.036, 0.002],
    [0.052, -0.010],
    [0.044, -0.016],
    [0.095, -0.044],
    [0.118, -0.040],
    [0.088, -0.055],
    [0.0, -0.055],
  ];
  const roofCap = placeGeometry(turned(capProfile, sides), ox, oy, oz);
  tintGeometry(topRing, 1.42, 1.22, 0.80, 0.05);
  tintGeometry(roofCap, 1.08, 0.98, 0.82, 0.10);

  // Sculpted tiered lower pedestal
  const baseProfile = [
    [0.0, -0.268],
    [0.028, -0.264],
    [0.048, -0.252],
    [0.092, -0.234],
    [0.102, -0.222],
    [0.076, -0.218],
    [0.0, -0.218],
  ];
  const base = placeGeometry(turned(baseProfile, sides), ox, oy, oz);
  tintGeometry(base, 1.05, 0.95, 0.80, 0.10);

  // Celadon jade bead + bronze collar + sage-green silk tassel below the lantern (matches reference!)
  const cord = placeGeometry(new T.CylinderGeometry(0.004, 0.004, 0.032, 4), ox, oy - 0.282, oz);
  const jadeDrop = placeGeometry(new T.SphereGeometry(0.017, 7, 5), ox, oy - 0.302, oz);
  const tasselCap = placeGeometry(new T.CylinderGeometry(0.012, 0.016, 0.022, 6), ox, oy - 0.326, oz);
  const tassel = placeGeometry(new T.ConeGeometry(0.022, 0.110, 7), ox, oy - 0.390, oz);
  tintGeometry(cord, 1.35, 1.15, 0.78, 0.05);
  tintGeometry(jadeDrop, 1.25, 1.55, 1.32, 0.06);
  tintGeometry(tasselCap, 1.40, 1.20, 0.80, 0.05);
  tintGeometry(tassel, 0.82, 1.15, 0.92, 0.08);

  const parts = [topRing, roofCap, base, cord, jadeDrop, tasselCap, tassel];

  // 6 carved bronze-wood ribs + upper & lower frame rings
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rx = Math.cos(a) * 0.083;
    const rz = Math.sin(a) * 0.083;
    const rib = placeGeometry(new T.CylinderGeometry(0.006, 0.006, 0.172, 4), ox + rx, oy - 0.138, oz + rz);
    tintGeometry(rib, 0.96, 0.86, 0.72, 0.08);
    parts.push(rib);
  }
  if (!perf) {
    const ringTop = placeGeometry(new T.TorusGeometry(0.082, 0.006, 4, sides), ox, oy - 0.064, oz, Math.PI / 2, 0, 0);
    const ringBot = placeGeometry(new T.TorusGeometry(0.080, 0.006, 4, sides), ox, oy - 0.212, oz, Math.PI / 2, 0, 0);
    tintGeometry(ringTop, 1.25, 1.08, 0.78, 0.05);
    tintGeometry(ringBot, 1.25, 1.08, 0.78, 0.05);
    parts.push(ringTop, ringBot);
  }

  return mergeNormalized(parts);
}

function buildLanternPaperGeometry(tier) {
  const perf = tier === "performance";
  // Hexagonal glowing rice-paper panes (y = -0.056 .. -0.220) with warm candle-center gradient.
  const profile = [
    [0.072, -0.220],
    [0.077, -0.176],
    [0.078, -0.138],
    [0.077, -0.096],
    [0.072, -0.056],
  ];
  const paper = turned(profile, perf ? 6 : 6);
  tintGeometry(paper, 1.0, 0.99, 0.96, 0.04);
  const pos = paper.attributes.position;
  const col = paper.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const dy = (pos.getY(i) + 0.142) / 0.082;
    const warm = 1.12 - 0.22 * Math.min(1, dy * dy);
    col.setXYZ(i, col.getX(i) * warm, col.getY(i) * (warm * 0.97), col.getZ(i) * (warm * 0.88));
  }
  col.needsUpdate = true;
  return mergeNormalized([paper]);
}

function buildChimeRingGeometry() {
  const ring = new T.TorusGeometry(0.24, 0.011, 5, 22);
  ring.rotateX(Math.PI / 2);
  ring.computeBoundingSphere();
  return ring;
}

const geometryCache = new Map();
const activeTierRefs = { standard: 0, performance: 0 };

function cacheKey(tier, trimStyle) {
  return `${tier}:${trimStyle}`;
}

function acquireGeometries(tier, trimStyle) {
  const key = cacheKey(tier, trimStyle);
  let entry = geometryCache.get(key);
  if (!entry) {
    const perf = tier === "performance";
    entry = {
      tier,
      cloak: buildCloakGeometry(tier, trimStyle),
      hood: buildHoodGeometry(tier),
      scarf: perf ? null : buildScarfGeometry(false, false),
      boot: buildBootGeometry(tier),
      staff: buildStaffGeometry(tier, perf),
      lanternFrame: perf ? null : buildLanternFrameGeometry(tier, 0, 0, 0),
      lanternPaper: buildLanternPaperGeometry(tier),
      chimeRing: perf ? null : buildChimeRingGeometry(),
    };
    geometryCache.set(key, entry);
  }
  activeTierRefs[tier] += 1;
  return entry;
}

function releaseTierRef(tier) {
  activeTierRefs[tier] = Math.max(0, activeTierRefs[tier] - 1);
}

export function disposeTravelerAvatarCache(tier = null) {
  let disposedCount = 0;
  for (const [key, entry] of geometryCache.entries()) {
    if (tier && entry.tier !== tier) continue;
    if (activeTierRefs[entry.tier] > 0) continue;
    for (const field of ["cloak", "hood", "scarf", "boot", "staff", "lanternFrame", "lanternPaper", "chimeRing"]) {
      entry[field]?.dispose();
    }
    geometryCache.delete(key);
    disposedCount += 1;
  }
  return disposedCount;
}

function triangleCount(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return geometry.index.count / 3;
  return geometry.attributes.position ? geometry.attributes.position.count / 3 : 0;
}

export function measureAvatarMetrics(root) {
  let visibleDrawCalls = 0;
  let peakDrawCalls = 0;
  let visibleTriangles = 0;
  let peakTriangles = 0;
  root.traverse(obj => {
    if (!obj.isMesh) return;
    const instances = obj.isInstancedMesh ? obj.count : 1;
    const tris = Math.round(triangleCount(obj.geometry) * instances);
    peakDrawCalls += 1;
    peakTriangles += tris;
    if (obj.visible) {
      visibleDrawCalls += 1;
      visibleTriangles += tris;
    }
  });
  return { visibleDrawCalls, peakDrawCalls, visibleTriangles, peakTriangles };
}

export function createTravelerAvatar(options = {}) {
  const tier = normalizeTier(options.tier);
  const perf = tier === "performance";
  let currentPaletteId = normalizePaletteId(options.palette, options.playerId);
  const trimStyle = normalizeTrimStyle(options.trimStyle, options.playerId);
  const initReducedMotion = Boolean(options.reducedMotion);

  const geos = acquireGeometries(tier, trimStyle);
  const p = TRAVELER_PALETTES[currentPaletteId];

  const root = new T.Group();
  root.name = "traveler-avatar";

  const cloakMat = createGarmentMaterial(p, false);
  const hoodMat = createGarmentMaterial(p, true);
  const scarfMat = perf ? null : createGarmentMaterial(p, false);
  const bootsMat = matte(p.boots, { vertexColors: true, roughness: 0.84 });
  const woodMat = matte(p.wood, { vertexColors: true, roughness: 0.72 });
  const paperMat = new T.MeshStandardMaterial({
    color: p.lantern,
    emissive: p.lanternGlow,
    emissiveIntensity: 0.62,
    roughness: 0.56,
    metalness: 0.0,
    vertexColors: true,
  });
  const chimeMat = perf
    ? null
    : new T.MeshBasicMaterial({
        color: p.chime,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });

  const ownedMaterials = [cloakMat, hoodMat, bootsMat, woodMat, paperMat];
  if (scarfMat) ownedMaterials.push(scarfMat);
  if (chimeMat) ownedMaterials.push(chimeMat);

  const bodyGroup = new T.Group();
  bodyGroup.name = "traveler-body";
  root.add(bodyGroup);

  const cloakMesh = new T.Mesh(geos.cloak, cloakMat);
  cloakMesh.name = "traveler-cloak";
  cloakMesh.position.set(0, 0.14, 0);
  cloakMesh.castShadow = false;
  cloakMesh.receiveShadow = false;
  bodyGroup.add(cloakMesh);

  const hoodPivot = new T.Group();
  hoodPivot.name = "traveler-hood-pivot";
  hoodPivot.position.set(0, 1.44, 0);
  bodyGroup.add(hoodPivot);

  const hoodMesh = new T.Mesh(geos.hood, hoodMat);
  hoodMesh.name = "traveler-hood";
  hoodMesh.castShadow = false;
  hoodMesh.receiveShadow = false;
  hoodPivot.add(hoodMesh);

  let scarfPivot = null;
  if (!perf) {
    scarfPivot = new T.Group();
    scarfPivot.name = "traveler-scarf-pivot";
    scarfPivot.position.set(0, 1.38, 0.16);
    bodyGroup.add(scarfPivot);

    const scarfMesh = new T.Mesh(geos.scarf, scarfMat);
    scarfMesh.name = "traveler-scarf";
    scarfMesh.castShadow = false;
    scarfMesh.receiveShadow = false;
    scarfPivot.add(scarfMesh);
  }

  const bootsMesh = new T.InstancedMesh(geos.boot, bootsMat, 2);
  bootsMesh.name = "traveler-boots";
  bootsMesh.castShadow = false;
  bootsMesh.receiveShadow = false;
  root.add(bootsMesh);

  const armPivot = new T.Group();
  armPivot.name = "traveler-lantern-arm";
  armPivot.position.set(0.35, 1.18, -0.06);
  bodyGroup.add(armPivot);

  const staffMesh = new T.Mesh(geos.staff, woodMat);
  staffMesh.name = "traveler-staff";
  staffMesh.castShadow = false;
  staffMesh.receiveShadow = false;
  armPivot.add(staffMesh);

  let lanternSwingPivot = null;
  let lanternPaperMesh = null;
  if (perf) {
    lanternPaperMesh = new T.Mesh(geos.lanternPaper, paperMat);
    lanternPaperMesh.name = "traveler-lantern-paper";
    lanternPaperMesh.position.set(0.08, -0.06, -0.33);
    lanternPaperMesh.castShadow = false;
    lanternPaperMesh.receiveShadow = false;
    armPivot.add(lanternPaperMesh);
  } else {
    lanternSwingPivot = new T.Group();
    lanternSwingPivot.name = "traveler-lantern-swing";
    lanternSwingPivot.position.set(0.08, -0.06, -0.33);
    armPivot.add(lanternSwingPivot);

    const frameMesh = new T.Mesh(geos.lanternFrame, woodMat);
    frameMesh.name = "traveler-lantern-frame";
    frameMesh.castShadow = false;
    frameMesh.receiveShadow = false;
    lanternSwingPivot.add(frameMesh);

    lanternPaperMesh = new T.Mesh(geos.lanternPaper, paperMat);
    lanternPaperMesh.name = "traveler-lantern-paper";
    lanternPaperMesh.castShadow = false;
    lanternPaperMesh.receiveShadow = false;
    lanternSwingPivot.add(lanternPaperMesh);
  }

  let chimeRingMesh = null;
  if (!perf) {
    chimeRingMesh = new T.Mesh(geos.chimeRing, chimeMat);
    chimeRingMesh.name = "traveler-chime-ring";
    chimeRingMesh.visible = false;
    chimeRingMesh.position.set(0.43, 1.02, -0.39);
    root.add(chimeRingMesh);
  }

  let disposed = false;
  let time = 0;
  let walkPhase = 0;
  let sitBlend = 0;
  let speedSmoothed = 0;
  let chimeTimer = 0;
  let waveTimer = 0;
  let lampSmoothed = 0.35;
  let lit = options.lit ?? true, unlitMix = Number(!lit), firstPersonMode = "world", opacity = 1, callStrength = 1;
  const silhouette = new T.Color(0x748399);

  const CHIME_DURATION = 1.15;
  const WAVE_DURATION = 1.0;

  const bootMatrix = new T.Matrix4();
  const bootPos = new T.Vector3();
  const bootQuat = new T.Quaternion();
  const bootEuler = new T.Euler(0, 0, 0, "YXZ");
  const bootScale = new T.Vector3(1, 1, 1);

  function updateBoots(stride, sit, grounded) {
    const airLift = grounded ? 0 : 0.05;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const swing = Math.sin(walkPhase + i * Math.PI) * stride;
      const lift = Math.max(0, Math.cos(walkPhase + i * Math.PI)) * stride * 0.45;
      const bx = side * (0.105 + sit * 0.025);
      const by = 0.0 + lift + airLift * (1 - sit) + sit * 0.01;
      const bz = -0.02 - sit * 0.20 + swing * 0.14;
      const pitch = sit * 0.28 + swing * 0.45 - airLift * 2.2;
      bootPos.set(bx, by, bz);
      bootEuler.set(pitch, side * sit * 0.14, 0);
      bootQuat.setFromEuler(bootEuler);
      bootMatrix.compose(bootPos, bootQuat, bootScale);
      bootsMesh.setMatrixAt(i, bootMatrix);
    }
    bootsMesh.instanceMatrix.needsUpdate = true;
  }

  function applyLamp(lampScale) {
    const clamped = Math.max(0, Math.min(2.0, lampScale));
    paperMat.emissiveIntensity = 0.38 + clamped * 0.65;
  }

  updateBoots(0, 0, true);
  applyLamp(lampSmoothed);

  function syncGarmentUniforms(mat, next) {
    const u = mat?.userData?.travelerUniforms;
    if (!u) return;
    u.uPrimaryColor.value.setHex(next.cloak);
    u.uAccentColor.value.setHex(next.accent);
    u.uGoldColor.value.setHex(next.gold);
    u.uCharmColor.value.setHex(next.charm);
    u.uSleeveColor.value.setHex(next.sleeve);
    u.uLeatherColor.value.setHex(next.wood);
  }

  function setPalette(paletteId) {
    if (disposed) return currentPaletteId;
    if (!Object.hasOwn(TRAVELER_PALETTES, paletteId)) return currentPaletteId;
    currentPaletteId = paletteId;
    const next = TRAVELER_PALETTES[paletteId];
    syncGarmentUniforms(cloakMat, next);
    syncGarmentUniforms(hoodMat, next);
    syncGarmentUniforms(scarfMat, next);
    bootsMat.color.setHex(next.boots);
    woodMat.color.setHex(next.wood);
    paperMat.color.setHex(next.lantern);
    paperMat.emissive.setHex(next.lanternGlow);
    if (chimeMat) chimeMat.color.setHex(next.chime);
    return currentPaletteId;
  }

  function triggerChime() {
    if (disposed) return;
    callStrength = 1;
    chimeTimer = CHIME_DURATION;
  }

  function triggerWave() {
    if (disposed) return;
    waveTimer = WAVE_DURATION;
  }

  function update(dtSeconds, state = {}) {
    if (disposed) return;
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSeconds) ? dtSeconds : 0));
    time += dt;

    const pose = state.pose === "sit" || state.pose === "walk" ? state.pose : "idle";
    const grounded = state.grounded !== undefined ? Boolean(state.grounded) : true;
    const reducedMotion = typeof state.reducedMotion === "boolean" ? state.reducedMotion : initReducedMotion;
    const rawSpeed = Number.isFinite(state.speed) ? Math.max(0, state.speed) : (pose === "walk" ? 2.4 : 0);
    const targetLamp = Number.isFinite(state.lampScale) ? state.lampScale : lampSmoothed;

    const blendRate = dt > 0 ? 1 - Math.exp(-dt * 9) : 1;
    const targetSit = pose === "sit" ? 1 : 0;
    sitBlend += (targetSit - sitBlend) * blendRate;
    speedSmoothed += (rawSpeed - speedSmoothed) * blendRate;
    lampSmoothed += (targetLamp - lampSmoothed) * (dt > 0 ? 1 - Math.exp(-dt * 4) : 1);

    const activeWalkSpeed = grounded && sitBlend < 0.5 ? speedSmoothed : 0;
    const stride = Math.min(1, activeWalkSpeed / 3.2);
    if (!reducedMotion && stride > 0.02) {
      walkPhase += dt * (4.2 + stride * 3.8);
    }

    if (chimeTimer > 0) chimeTimer = Math.max(0, chimeTimer - dt);
    if (waveTimer > 0) waveTimer = Math.max(0, waveTimer - dt);
    const chimeProgress = chimeTimer > 0 ? 1 - chimeTimer / CHIME_DURATION : 0;
    const waveProgress = waveTimer > 0 ? 1 - waveTimer / WAVE_DURATION : 0;
    const chimeLift = chimeTimer > 0 ? Math.sin(chimeProgress * Math.PI) : 0;
    const waveLift = waveTimer > 0 ? Math.sin(waveProgress * Math.PI) : 0;
    const actionLift = Math.max(chimeLift, waveLift);

    const breath = reducedMotion ? 0 : Math.sin(time * 2.1) * 0.012 * (1 - sitBlend * 0.5);
    const walkBob = reducedMotion ? 0 : Math.abs(Math.sin(walkPhase)) * 0.032 * stride;
    const walkSway = reducedMotion ? 0 : Math.sin(walkPhase) * 0.035 * stride;

    bodyGroup.position.y = breath + walkBob;
    bodyGroup.rotation.z = walkSway;

    cloakMesh.position.y = 0.14 - sitBlend * 0.11;
    cloakMesh.scale.set(1 + sitBlend * 0.12, 1 - sitBlend * 0.44, 1 + sitBlend * 0.14);

    hoodPivot.position.y = 1.44 - sitBlend * 0.72;
    hoodPivot.rotation.x = sitBlend * 0.06 - actionLift * 0.10;
    hoodPivot.rotation.y = reducedMotion ? 0 : Math.sin(time * 0.75) * 0.05 * (1 - stride * 0.5);

    if (scarfPivot) {
      scarfPivot.position.y = 1.38 - sitBlend * 0.66;
      scarfPivot.rotation.x = reducedMotion
        ? 0.04 + sitBlend * 0.10
        : 0.06 + stride * 0.36 + Math.sin(time * 3.1 + walkPhase * 0.5) * (0.035 + stride * 0.08);
      scarfPivot.rotation.z = reducedMotion ? 0 : Math.cos(time * 2.3) * (0.025 + stride * 0.04);
    }

    armPivot.position.set(0.35 + sitBlend * 0.05, 1.18 - sitBlend * 0.54 + actionLift * 0.08, -0.06 - sitBlend * 0.05);
    armPivot.rotation.x = actionLift * 0.52 - (reducedMotion ? 0 : Math.sin(walkPhase) * 0.07 * stride);
    armPivot.rotation.z = -sitBlend * 0.10 - (waveTimer > 0 && !reducedMotion ? Math.sin(waveProgress * Math.PI * 3) * 0.12 : 0);

    if (lanternSwingPivot) {
      lanternSwingPivot.rotation.x = -armPivot.rotation.x * 0.75 + (reducedMotion ? 0 : Math.sin(walkPhase - 0.8) * 0.12 * stride);
      lanternSwingPivot.rotation.z = -armPivot.rotation.z * 0.6 + (reducedMotion ? 0 : Math.cos(time * 1.9) * 0.04);
    }

    if (chimeRingMesh && chimeMat) {
      if (chimeTimer > 0 && !reducedMotion) {
        chimeRingMesh.visible = true;
        chimeRingMesh.position.set(
          armPivot.position.x + 0.08,
          bodyGroup.position.y + armPivot.position.y - 0.14 + actionLift * 0.16,
          armPivot.position.z - 0.33,
        );
        const s = 0.65 + chimeProgress * 2.1;
        chimeRingMesh.scale.set(s, 1, s);
        chimeMat.opacity = Math.sin(chimeProgress * Math.PI) * 0.65 * opacity;
      } else {
        chimeRingMesh.visible = false;
        chimeMat.opacity = 0;
      }
    }

    updateBoots(reducedMotion ? 0 : stride, sitBlend, grounded);
    applyLamp(lampSmoothed + chimeLift * 0.55 * callStrength);
    if (firstPersonMode !== "world" && chimeRingMesh) chimeRingMesh.visible = false;
    if (firstPersonMode === "first-person-lower") {
      cloakMesh.visible = bootsMesh.visible = pose === "sit" || state.pitch < -.45;
    }
    unlitMix += (Number(!lit) - unlitMix) * blendRate;
    cloakMat.userData.travelerUniforms.uUnlitMix.value = unlitMix;
    hoodMat.userData.travelerUniforms.uUnlitMix.value = unlitMix;
    if (scarfMat) scarfMat.userData.travelerUniforms.uUnlitMix.value = unlitMix;
    const palette = TRAVELER_PALETTES[currentPaletteId];
    bootsMat.color.setHex(palette.boots).lerp(silhouette, unlitMix);
    woodMat.color.setHex(palette.wood).lerp(silhouette, unlitMix);
  }

  function setFirstPersonMode(mode) {
    firstPersonMode = mode;
    root.visible = mode !== "hidden";
    hoodPivot.visible = armPivot.visible = mode === "world";
    if (scarfPivot) scarfPivot.visible = mode === "world";
    if (chimeRingMesh && mode !== "world") chimeRingMesh.visible = false;
    cloakMesh.visible = bootsMesh.visible = mode === "world";
    cloakMat.userData.travelerUniforms.uLowerOnly.value = Number(mode === "first-person-lower");
  }

  function setOpacity(value) {
    opacity = value;
    for (const mat of ownedMaterials) {
      if (mat === chimeMat) continue;
      mat.opacity = value;
      mat.transparent = value < .995;
      mat.depthWrite = !mat.transparent;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    root.removeFromParent();
    bootsMesh.dispose();
    for (const mat of ownedMaterials) mat.dispose();
    releaseTierRef(tier);
  }

  const metrics = measureAvatarMetrics(root);

  return {
    root,
    get paletteId() {
      return currentPaletteId;
    },
    trimStyle,
    tier,
    metrics,
    getEyeWorldY() {
      return bodyGroup.position.y + hoodPivot.position.y + 0.21;
    },
    getHoodTopWorldY() {
      return bodyGroup.position.y + hoodPivot.position.y + 0.34;
    },
    update,
    setPalette,
    setLitState(value) { lit = Boolean(value); },
    setFirstPersonMode,
    setOpacity,
    getHeadAnchor: (target = new T.Vector3()) => hoodPivot.localToWorld(target.set(0, .34, 0)),
    getLanternAnchor: (target = new T.Vector3()) => lanternPaperMesh.getWorldPosition(target),
    triggerCall(strength) { triggerChime(); callStrength = strength === 2 ? 2 : 1; },
    triggerChime,
    triggerWave,
    dispose,
  };
}
