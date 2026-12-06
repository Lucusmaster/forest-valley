import * as T from "three";
export { cloneModel } from "./scene-model-placement.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import heronURL from "./models/heron.glb";
import fishGudgeonURL from "./models/fish_gudgeon.glb";
import fishCarpURL from "./models/fish_carp.glb";
import fishChubURL from "./models/fish_chub.glb";
import dragonflyURL from "./models/dragonfly.glb";
import butterflyURL from "./models/butterfly.glb";
import fishingRodURL from "./models/fishing_rod.glb";
import bobberURL from "./models/bobber.glb";
import dockPropsURL from "./models/dock_props.glb";
import lotusFlowerURL from "./models/lotus_flower.glb";
import bracketFungiURL from "./models/bracket_fungi.glb";
import seatRockURL from "./models/seat_rock.glb";
import rockCliffURL from "./models/rock_cliff.glb";
import rockCragURL from "./models/rock_crag.glb";
import rockBoulderAURL from "./models/rock_boulder_a.glb";
import rockBoulderBURL from "./models/rock_boulder_b.glb";
import rockBoulderCURL from "./models/rock_boulder_c.glb";
import fallenLogURL from "./models/fallen_log.glb";
import treeStumpURL from "./models/tree_stump.glb";
import lanternURL from "./models/lantern.glb";
import travelerV2CloakURL from "./models/traveler_v2_cloak.glb";
import travelerV2HoodURL from "./models/traveler_v2_hood.glb";
import travelerV2LanternURL from "./models/traveler_v2_lantern.glb";

import resident_turtle from "./models/resident_turtle.glb";
import resident_fox from "./models/resident_fox.glb";
import camp_hearth_stump from "./models/camp_hearth_stump.glb";
import camp_campfire_ring from "./models/camp_campfire_ring.glb";
import garden_stone_lantern from "./models/garden_stone_lantern.glb";
import garden_bridge_post from "./models/garden_bridge_post.glb";

const OPTIONAL_ASSET_URLS = {
  resident_turtle,
  resident_fox,
  camp_hearth_stump,
  camp_campfire_ring,
  garden_stone_lantern,
  garden_bridge_post,
};

const ASSET_URLS = {
  heron: heronURL,
  fishGudgeon: fishGudgeonURL,
  fishCarp: fishCarpURL,
  fishChub: fishChubURL,
  dragonfly: dragonflyURL,
  butterfly: butterflyURL,
  fishingRod: fishingRodURL,
  bobber: bobberURL,
  dockProps: dockPropsURL,
  lotusFlower: lotusFlowerURL,
  bracketFungi: bracketFungiURL,
  seatRock: seatRockURL,
  rockCliff: rockCliffURL,
  rockCrag: rockCragURL,
  rockBoulderA: rockBoulderAURL,
  rockBoulderB: rockBoulderBURL,
  rockBoulderC: rockBoulderCURL,
  fallenLog: fallenLogURL,
  treeStump: treeStumpURL,
  lantern: lanternURL,
  traveler_v2_cloak: travelerV2CloakURL,
  traveler_v2_hood: travelerV2HoodURL,
  traveler_v2_lantern: travelerV2LanternURL,
};

let cache = null;
let loadingPromise = null;
let realmLoadingPromise = null;

function yieldMainThread() {
  return new Promise(resolve => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

async function fetchGLBBuffer(url) {
  const source = new URL(url, import.meta.url);
  const response = await fetch(source);
  if (!response.ok) throw new Error(`GLB ${response.status}: ${source.pathname}`);
  return { buffer: await response.arrayBuffer(), baseUrl: new URL(".", source).href };
}

function parseGLBBuffer(loader, buffer, baseUrl) {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, baseUrl, (gltf) => resolve(gltf.scene), reject);
  });
}

const tmpColor = new T.Color();

function ensureColor3(geometry) {
  const pos = geometry.attributes.position;
  const count = pos.count;
  const col = geometry.attributes.color;
  const rgb = new Float32Array(count * 3);
  if (col) {
    for (let i = 0; i < count; i++) {
      tmpColor.fromBufferAttribute(col, i);
      rgb[i * 3] = tmpColor.r;
      rgb[i * 3 + 1] = tmpColor.g;
      rgb[i * 3 + 2] = tmpColor.b;
    }
  } else {
    rgb.fill(1);
  }
  geometry.setAttribute("color", new T.BufferAttribute(rgb, 3));
}

function ensureUv(geometry) {
  if (geometry.attributes.uv) return;
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.5 + 0.5;
    uv[i * 2 + 1] = pos.getZ(i) * 0.5 + 0.5;
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
}

/**
 * Extracts and merges all mesh geometries inside a parsed GLB root into a
 * normalized BufferGeometry with position, normal, uv, and 3-channel color.
 */
export function extractMergedGeometry(root, { rotateY = 0, scale = 1 } = {}) {
  const parts = [];
  root.updateWorldMatrix(true, true);
  const extra = new T.Matrix4();
  if (rotateY) extra.makeRotationY(rotateY);
  if (scale !== 1) extra.scale(new T.Vector3(scale, scale, scale));

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    if (rotateY || scale !== 1) g.applyMatrix4(extra);
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    if (nonIndexed !== g) g.dispose();
    ensureColor3(nonIndexed);
    ensureUv(nonIndexed);
    if (!nonIndexed.attributes.normal) nonIndexed.computeVertexNormals();
    // Keep only canonical attributes so mergeGeometries never fails on mismatches.
    for (const key of Object.keys(nonIndexed.attributes)) {
      if (!["position", "normal", "uv", "color"].includes(key)) {
        nonIndexed.deleteAttribute(key);
      }
    }
    parts.push(nonIndexed);
  });

  if (!parts.length) return new T.BufferGeometry();
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) parts.forEach((p) => p.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Normalizes materials on an imported GLB subtree for Three.js wildlife/props.
 */
export function prepareGLBMaterials(root, {
  doubleSide = false, emissive = null, emissiveIntensity = 0,
  minRoughness = 0.38, maxRoughness = 0.94, envMapIntensity = 0.85,
} = {}) {
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of materials) {
      if (doubleSide) material.side = T.DoubleSide;
      if (emissive && material.emissive && !material.emissive.getHex()) {
        material.emissive.set(emissive);
        material.emissiveIntensity = emissiveIntensity;
      }
      if (typeof material.roughness === "number") {
        material.roughness = T.MathUtils.clamp(material.roughness, minRoughness, maxRoughness);
      }
      if ("envMapIntensity" in material) material.envMapIntensity = envMapIntensity;
    }
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
  return root;
}

export function preloadModels({ realm = false } = {}) {
  if (realm) {
    return realmLoadingPromise ??= import("./secret-realm-models.js")
      .then(({ ASSET_URLS }) => loadModelScenes(Object.entries(ASSET_URLS), true))
      .then(scenes => ({ scenes }));
  }
  if (cache) return Promise.resolve(cache);
  if (loadingPromise) return loadingPromise;
  loadingPromise = loadModelScenes(Object.entries({ ...ASSET_URLS, ...OPTIONAL_ASSET_URLS })).then(async scenes => {
    prepareGLBMaterials(scenes.heron, { minRoughness: 0.18, doubleSide: true, emissive: "#524c3e", emissiveIntensity: 0.08 });
    prepareGLBMaterials(scenes.fishGudgeon, { minRoughness: 0.18, doubleSide: true, emissive: "#28362e", emissiveIntensity: 0.16 });
    prepareGLBMaterials(scenes.fishCarp, { minRoughness: 0.18, doubleSide: true, emissive: "#4a3e22", emissiveIntensity: 0.18 });
    prepareGLBMaterials(scenes.fishChub, { minRoughness: 0.18, doubleSide: true, emissive: "#273836", emissiveIntensity: 0.16 });
    prepareGLBMaterials(scenes.dragonfly, { minRoughness: 0.18, doubleSide: true });
    prepareGLBMaterials(scenes.butterfly, { doubleSide: true });
    prepareGLBMaterials(scenes.fishingRod);
    prepareGLBMaterials(scenes.bobber, { minRoughness: 0.18 });
    prepareGLBMaterials(scenes.dockProps);

    const mergeSpecs = [
      ["fishChubSwim", scenes.fishChub, { rotateY: -Math.PI * 0.5 }],
      ["lotusFlower", scenes.lotusFlower],
      ["bracketFungi", scenes.bracketFungi],
      ["seatRock", scenes.seatRock],
      ["rockCliff", scenes.rockCliff],
      ["rockCrag", scenes.rockCrag],
      ["rockBoulderA", scenes.rockBoulderA],
      ["rockBoulderB", scenes.rockBoulderB],
      ["rockBoulderC", scenes.rockBoulderC],
      ["fallenLog", scenes.fallenLog],
      ["treeStump", scenes.treeStump],
    ];
    const geo = {};
    for (let i = 0; i < mergeSpecs.length; i++) {
      const [name, root, opts] = mergeSpecs[i];
      geo[name] = extractMergedGeometry(root, opts);
      if (i % 3 === 2 && i + 1 < mergeSpecs.length) await yieldMainThread();
    }

    cache = { scenes, geo };
    return cache;
  }).catch(error => {
    console.warn("Valley model upgrades unavailable; keeping procedural models.", error);
    return null;
  });
  return loadingPromise;
}

export function onModelsReady(callback) {
  let cancelled = false;
  if (cache) {
    callback(cache);
    return () => {};
  }
  preloadModels().then((models) => {
    if (!cancelled && models) callback(models);
  });
  return () => {
    cancelled = true;
  };
}

async function loadModelScenes(entries, optional = false) {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const isOptional = key => optional || Object.prototype.hasOwnProperty.call(OPTIONAL_ASSET_URLS, key);
  const fetched = await Promise.all(entries.map(async ([key, url]) => {
    try { return [key, await fetchGLBBuffer(url)]; }
    catch (error) { if (!isOptional(key)) throw error; return [key, null]; }
  }));
  const scenes = {};
  for (let i = 0; i < fetched.length; i += 4) {
    await Promise.all(fetched.slice(i, i + 4).map(async ([key, asset]) => {
      if (!asset) return;
      try {
        const root = await parseGLBBuffer(loader, asset.buffer, asset.baseUrl);
        if (isOptional(key)) prepareGLBMaterials(root);
        scenes[key] = root;
      } catch (error) {
        if (!isOptional(key)) throw error;
      }
    }));
    if (i + 4 < fetched.length) await yieldMainThread();
  }
  return scenes;
}
