import { freezeLocalTransform, freezeWorldTransform, instanceLanterns, mergeRigidParts } from "./static-meshes.js";
import { makeThumbnail } from "./codex.js";
import { createHeldInstrument } from "./held-instrument.js";
import { createCardInspector } from "./card-inspector.js";
import { createTarotCards } from "./tarot-card.js";
import { ValleyWeather, getWeatherProfile } from "./weather.js";
import { ATMOSPHERE_PRESETS, createAtmosphereController } from "./atmosphere.js";
import { MOBILE_RELIGHTING } from "./atmosphere-photoreal.js";
import { createTightShadowTracker, createSunlitDustMotes, AutoExposureController } from "./overworld-photoreal-fx.js";
import { addValleyWeatherFX } from "./valley-weather-fx.js";
import { createValleyEnvironment } from "./valley-ibl.js";
import { createRealHdriEnvironment } from "./valley-ibl-hdri.js";
import { detectDeviceProfile, qualityDpr } from "./device-profile.js";
import { createLightPool, registerAttachedLight } from "./light-pool.js";
import { ZoneStreamer } from "./zone-streamer.js";
import { createZoneProxies } from "./zone-proxies.js";
import { DynamicResolutionController } from "./drs.js";
import { InstancedFrustumCompactor } from "./perf-level3-instancing.js";
import { StaticShadowAmortizer, prewarmValleyPipelines } from "./genshin-post-pipeline.js";
import { GenshinDrsGovernor } from "./genshin-camera-and-drs.js";
import { OpenWorldChunkStreamer, applyChunkTierToSceneNode, createCrossCardTreeImpostor } from "./genshin-world-streaming.js";
import { applyGenshinRainWetness } from "./genshin-visual-enhancers.js";
import { markForWaterReflection, REFLECTION_LAYER, RealtimePlanarWaterRig } from "./genshin-water-reflection.js";
import { addLanternBottle } from "./lantern-bottle.js";
import { addResidents } from "./residents.js";
import { addSecretRealms } from "./secret-realms.js";
import { addDandelions } from "./dandelion-field.js";
import { addForageCamp } from "./forage-camp.js";
import { addGardenArtistry, gardenClearance, gardenSightClearance } from "./garden-artistry.js";
import { buildGardenBridge } from "./garden-bridge.js";
import { addGardenCorridor, corridorArtClearance } from "./garden-corridor.js";
import { createGardenMaples } from "./garden-maples.js";
import { addGardenReturn } from "./garden-return.js";
import { addSoundConches } from "./sound-conch.js";
import { isNewYearWindow } from "./valley-date.js";
import { addFishing } from "./fishing-scene.js";
import { createSceneCameraRaycast } from "./third-person-camera.js";
import horizonURL from "./gouache-sky.webp";
import atlasURL from "./foliage-atlas.webp";
import mossURL from "./moss.webp";
import slateURL from "./slate.webp";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { SimplifyModifier } from "three/addons/modifiers/SimplifyModifier.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { createSurfaceKit } from "./surface-kit.js";
import { addVegetation } from "./vegetation.js";
import { addTrailMoments } from "./trail-moments.js";
import { createCreekReflection } from "./creek-reflection.js";
import { addCreekMist, addSunShafts } from "./creek-mist.js";
import { addWoodlandDetails } from "./woodland-details.js";
import { addRavine } from "./ravine.js";
import { createValleyGrade } from "./valley-grade.js";
import { createRenderProfiler } from "./render-profiler.js";
import { createShadowDepthWarmup } from "./shadow-depth-warmup.js";
import { addWetland } from "./wetland.js";
import { addEcology } from "./ecology.js";
import { onModelsReady, preloadModels } from "./model-kit.js";
import { skyHeading, skyShader, createFarRidges } from "./valley-sky.js";
import {
  clamp,
  rng,
  ground,
  waterLevel,
  riverX,
  riverHalfWidth,
  bankDistance,
  nearPath,
  paths,
  bridgeDeck,
  onFishingDeck,
  fishingSpot,
  spawn,
  bridgeX,
  bridgeZ,
  seat,
  trailMoments,
  realmClearance,
  tarotStandClearance,
  worldEdge,
  worldAxes,
  southStart,
  moonLakeZ,
} from "./terrain.js";
import { addSouthValley } from "./south-valley.js";

function landscapeHeight(x, z) {
  const edge = Math.max(...worldAxes(x, z).map(Math.abs));
  const outside = clamp((edge - 1) / 0.17, 0, 1);
  const blend = outside * outside * (3 - 2 * outside);
  const hills = 9 + 2.7 * Math.cos(x * 0.071 + z * 0.12)
    + 3.2 * Math.sin(z * 0.063 - x * 0.038);
  return ground(x, z) * (1 - blend) + hills * blend;
}

function makeSlateShelf() {
  const p = [], c = [], uv = [], indices = [];
  const n = 12;
  const planes = [[-0.64, 0.82], [-0.25, 1], [0.25, 1], [0.54, 0.87], [0.68, 0.59]];
  const strata = [
    "#788290", "#717c87", "#858990", "#aaa29a", "#aca085",
  ].map((value) => new T.Color(value));
  for (const [band, [height, radius]] of planes.entries()) {
    for (let i = 0; i <= n; i++) {
      const angle = (i / n) * Math.PI * 2;
      const tooth = 1 + 0.10 * Math.sin(angle * 4.0 + 0.5) + 0.09 * Math.sin(angle * 7.0);
      const x = Math.cos(angle) * radius * tooth;
      const z = Math.sin(angle) * radius * tooth;
      const y = height + 0.095 * Math.sin(angle * 2.0 + band * 0.65) - x * 0.21;
      p.push(x + band * 0.047, y, z);
      const shade = 0.86 + 0.14 * Math.cos(angle * 5 + 0.4);
      const tint = strata[band];
      c.push(tint.r * shade, tint.g * shade, tint.b * shade);
      uv.push(i / n, (y + 0.64) * 0.70);
      if (band + 1 < planes.length && i < n) {
        const a = band * (n + 1) + i;
        const b = a + n + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const cap = p.length / 3;
  p.push(0.15, 0.64, 0);
  c.push(strata[4].r, strata[4].g, strata[4].b);
  uv.push(0.5, 0.91);
  const top = (planes.length - 1) * (n + 1);
  for (let i = 0; i < n; i++) indices.push(cap, top + i + 1, top + i);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(c, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

import { addValleyRituals } from "./valley-ritual-scene.js";
import { addSeasonParticles, resolveSeason } from "./seasons.js";

export function createScene(holder, onWildlifeFlight, options = {}) {
  const mobile = matchMedia("(pointer: coarse)").matches;
  const atmosphere = createAtmosphereController(options.atmosphere || "dusk");
  const renderer = new T.WebGLRenderer({
    antialias: false,
    powerPreference: "high-performance",
  });
  const performanceCapture = createRenderProfiler(renderer);
  const deviceProfile = detectDeviceProfile(renderer, mobile);
  let qualityMode = options.quality || "auto";
  let autoTier = deviceProfile.initialTier;
  const selectedTier = () => qualityMode === "high" ? 0 : qualityMode === "balanced" ? 1 : qualityMode === "performance" ? 2 : autoTier;
  let activeTier = selectedTier();
  let targetDpr = qualityDpr(activeTier, mobile, devicePixelRatio);
  const resolution = new DynamicResolutionController({ mobile });
  renderer.setPixelRatio(targetDpr);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = atmosphere.lights.exposure;
  renderer.shadowMap.enabled = !deviceProfile.isSoftwareGL;
  renderer.shadowMap.type = deviceProfile.isLowEnd ? T.PCFShadowMap : T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  holder.append(renderer.domElement);
  const scene = new T.Scene();
  freezeLocalTransform(scene);
  const lightPool = createLightPool(scene, { mobile, tier: activeTier });
  const registerLamp = (root, id, offset, color, distance, intensity) =>
    registerAttachedLight(lightPool, root, id, offset, color, distance,
      () => intensity * atmosphere.uniforms.uLampScale.value);
  scene.background = atmosphere.uniforms.uFogColor.value.clone();
  scene.fog = new T.FogExp2(atmosphere.uniforms.uFogColor.value.getHex(), atmosphere.lights.fogDensity);
  const camera = new T.PerspectiveCamera(68, 1, 0.12, 580);
  camera.rotation.order = "YXZ";
  scene.add(camera);
  const grade = createValleyGrade(renderer, scene, camera, mobile, atmosphere.uniforms, deviceProfile.msaaSamples);
  const tracked = new Set(),
    colliders = [],
    rand = rng(88124),
    color = new T.Color(),
    dummy = new T.Object3D();
  const held = createHeldInstrument(camera, tracked);
  const makeCard = createTarotCards(tracked, renderer.capabilities.getMaxAnisotropy());
  const cardInspector = createCardInspector(camera, tracked, makeCard);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const hemi = new T.HemisphereLight(
    atmosphere.lights.hemiSky.getHex(),
    atmosphere.lights.hemiGround.getHex(),
    atmosphere.lights.hemiIntensity,
  );
  const sun = new T.DirectionalLight(atmosphere.lights.sunColor.getHex(), atmosphere.lights.sunIntensity);
  sun.target.position.set(-5, 2, 6);
  sun.position.copy(sun.target.position).addScaledVector(atmosphere.uniforms.uSunDirection.value, 112);
  sun.castShadow = true;
  const shadowSize = deviceProfile.shadowSize;
  const shadowSpan = mobile || deviceProfile.isLowEnd ? 34 : 28;
  sun.castShadow = !deviceProfile.isSoftwareGL;
  const shadowDepthWarmup = createShadowDepthWarmup(renderer, scene, camera, sun,
    options.shadowDepthWarmup, [1 << REFLECTION_LAYER, 1 << 6]);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const tightShadow = createTightShadowTracker(sun, { shadowSpan, mapSize: shadowSize });
  const autoExposure = new AutoExposureController({ baseExposure: 1.04 });
  const sunlitDust = createSunlitDustMotes(mobile ? 120 : 260);
  const skyBounce = new T.DirectionalLight(
    atmosphere.lights.bounceColor.getHex(),
    atmosphere.lights.bounceIntensity,
  );
  skyBounce.position.set(-31, 25, 34);
  scene.add(hemi, sun, sun.target, skyBounce, sunlitDust.points);
  markForWaterReflection(hemi, false);
  markForWaterReflection(sun, false);
  markForWaterReflection(skyBounce, false);
  const proceduralEnv = createValleyEnvironment(renderer, tracked);
  const valleyEnv = createRealHdriEnvironment(renderer, proceduralEnv);
  valleyEnv.apply(scene, atmosphere.getPresetId(), ATMOSPHERE_PRESETS[atmosphere.getPresetId()]?.iblIntensity ?? 0.85);

  const textureLoader = new T.TextureLoader();
  function tiledTexture(url) {
    const texture = textureLoader.load(url);
    texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = Math.min(deviceProfile.maxAnisotropy, renderer.capabilities.getMaxAnisotropy());
    tracked.add(texture);
    return texture;
  }
  const horizon = textureLoader.load(
    new URL(horizonURL, import.meta.url).href,
    () => (renderer.shadowMap.needsUpdate = true),
  );
  horizon.wrapS = T.MirroredRepeatWrapping;
  horizon.colorSpace = T.SRGBColorSpace;
  tracked.add(horizon);
  const mirror = createCreekReflection(renderer, mobile);
  let avatarMirror;
  const avatarMirrorClear = new T.Color();
  function renderRealmAvatarReflection(profile) {
    const waterMesh = secretRealm.reflectionWater;
    const u = waterMesh.material.uniforms;
    u.uAvatarReflectionReady.value = 0;
    if (camera.position.y <= waterMesh.position.y) return;
    const visible = socialWorld?.avatar.drawReflection(() => {
      avatarMirror ??= new RealtimePlanarWaterRig(renderer, {
        resolutionScale: .33, maxDimension: 320, reflectionFar: 42,
      });
      const background = scene.background, clearAlpha = renderer.getClearAlpha();
      renderer.getClearColor(avatarMirrorClear);
      const lights = new Map();
      for (const light of [...scene.children, ...secretRealm.group.children]) {
        if (!light.isLight) continue;
        lights.set(light, light.layers.mask);
        light.layers.enable(REFLECTION_LAYER);
      }
      scene.background = null;
      renderer.setClearColor(0, 0);
      try {
        avatarMirror.waterLevel = waterMesh.position.y;
        return avatarMirror.render(scene, camera, waterMesh, profile);
      } finally {
        scene.background = background;
        renderer.setClearColor(avatarMirrorClear, clearAlpha);
        for (const [light, mask] of lights) light.layers.mask = mask;
      }
    });
    if (visible) {
      u.uAvatarReflection.value = avatarMirror.texture;
      u.uAvatarReflectionMatrix.value = avatarMirror.textureMatrix;
      u.uAvatarReflectionReady.value = 1;
    }
  }
  const surfaces = createSurfaceKit(
    T,
    {
      ground, riverX, riverHalfWidth, rng, clamp, horizon, mirror, mobile, environment: scene.environment,
      rockTexture: tiledTexture(new URL(slateURL, import.meta.url).href),
      soilTexture: tiledTexture(new URL(mossURL, import.meta.url).href),
      atmosphereUniforms: atmosphere.uniforms,
    },
    tracked,
  );
  const sky = new T.Mesh(
    new T.SphereGeometry(480, 48, 28),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        panorama: { value: horizon },
        panoramaHeading: { value: skyHeading },
        sunDirection: atmosphere.uniforms.uSunDirection,
        uSkyCool: atmosphere.uniforms.uSkyCool,
        uSkyWarm: atmosphere.uniforms.uSkyWarm,
        uSunTint: atmosphere.uniforms.uSunTint,
        uSkyHorizon: atmosphere.uniforms.uSkyHorizon,
        uFogColor: atmosphere.uniforms.uFogColor,
        uStarStrength: atmosphere.uniforms.uStarStrength,
        uSkyTime: atmosphere.uniforms.uSkyTime,
        uCloudCover: atmosphere.uniforms.uCloudCover,
        uCloudDarkness: atmosphere.uniforms.uCloudDarkness,
        uCloudPhase: atmosphere.uniforms.uCloudPhase,
        uFogVeil: atmosphere.uniforms.uFogVeil,
        uLightningFlash: atmosphere.uniforms.uLightningFlash,
        uLightningDir: atmosphere.uniforms.uLightningDir,
        uShaderDetail: atmosphere.uniforms.uShaderDetail,
      },
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        ${skyShader}
        varying vec3 vDirection;
        void main() {
          vec3 ray = normalize(vDirection);
          gl_FragColor = vec4(skyRadiance(ray), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  // Fill only the pixels left by opaque geometry on the mobile forward path.
  if (mobile) sky.renderOrder = 1;
  sky.userData.isSky = true;
  scene.add(sky);
  markForWaterReflection(sky, false);
  const atlas = textureLoader.load(
    new URL(atlasURL, import.meta.url).href,
    () => (renderer.shadowMap.needsUpdate = true),
  );
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tracked.add(atlas);

  // Shared indexed vertices retain a continuous, smooth bank at walking height.
  const step = .95;
  const nx = Math.round((worldEdge.east + 17) / step) * 2;
  const flank = Math.round((-worldEdge.north + 15.55) / step);
  const southRows = Math.ceil((worldEdge.south * 1.23 - flank * step) / step);
  const landBounds = { east: nx * step / 2, north: -flank * step, south: (flank + southRows) * step };
  const reflectionTerrainVariants = [];
  function addLand(start, nz, parent) {
    const
    p = [],
    c = [],
    tread = [],
    habitat = [],
    uv = [],
    indices = [];
  const moss = new T.Color("#5c7d4d"),
    meadow = new T.Color("#7da356"),
    woodland = new T.Color("#456d4c"),
    leafMould = new T.Color("#6e654f"),
    slopeGrass = new T.Color("#759c52"),
    bank = new T.Color("#877c62"),
    dampGravel = new T.Color("#555d54"),
    path = new T.Color("#b2a083"),
    dampPath = new T.Color("#776f69"),
    trailColor = new T.Color();
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) * step,
        z = start + j * step,
        y = landscapeHeight(x, z),
        d = bankDistance(x, z),
        trail = nearPath(x, z);
      const forest = clamp((-x - 16) / 27, 0, 1);
      const broadPatch = Math.sin(x * 0.21 + z * 0.149 + 1.5 * Math.sin(z * 0.31));
      const brokenPatch =
        Math.sin(x * 0.54 + Math.cos(z * 0.27) * 3) * Math.cos(z * 0.32);
      const finePatch = Math.sin(x * 1.26 - z * 0.96) * Math.cos(z * 1.74);
      const damp = clamp((3.7 - d + brokenPatch) / 5.3, 0, 1);
      const exposed = clamp((y - 5.8) / 8 + broadPatch * 0.19, 0, 1) * (1 - forest);
      const variation = clamp(
        0.50 + broadPatch * 0.26 + brokenPatch * 0.24 + finePatch * 0.11,
        0,
        1,
      );
      color
        .copy(moss)
        .lerp(meadow, variation)
        .lerp(woodland, forest * (0.62 + 0.23 * brokenPatch))
        .lerp(leafMould, forest * clamp((finePatch + broadPatch * .67) * .48, 0, .42))
        .lerp(slopeGrass, exposed * (0.49 + .23 * broadPatch));
      trailColor.copy(path).lerp(dampPath, variation * 0.62 + forest * 0.20);
      color
        .lerp(bank, clamp((3.6 - d + brokenPatch * 1.25) * 0.29, 0, 0.95))
        .lerp(dampGravel, clamp((1.2 - d) * 0.62, 0, 0.78))
        .lerp(trailColor, clamp((2.3 - trail + finePatch * 0.28) * 0.74, 0, 1));
      color.multiplyScalar((2.53 + finePatch * 0.16 - forest * 0.23) * (mobile ? 0.74 : 1));
      p.push(x, y, z);
      c.push(color.r, color.g, color.b);
      tread.push(clamp((2.36 - trail + brokenPatch * 0.24) * 0.83, 0, 1));
      habitat.push(forest, damp);
      uv.push(x / 3.5, z / 3.5);
      if (i < nx && j < nz) {
        const a = j * (nx + 1) + i,
          b = a + 1,
          k = a + nx + 1;
        indices.push(a, k, b, b, k, k + 1);
      }
    }
  const terrain = new T.BufferGeometry();
  terrain.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  terrain.setAttribute("color", new T.Float32BufferAttribute(c, 3));
  terrain.setAttribute("tread", new T.Float32BufferAttribute(tread, 1));
  terrain.setAttribute("habitat", new T.Float32BufferAttribute(habitat, 2));
  terrain.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  terrain.setIndex(indices);
  terrain.computeVertexNormals();
  function mount(geometry) {
    const land = new T.Mesh(geometry, surfaces.groundMaterial);
    land.receiveShadow = true;
    parent.add(land);
    freezeWorldTransform(land);
    tracked.add(geometry);
    return land;
  }
  function mountTiles(tile) {
    // Share the full terrain's positions, normals, UVs and colors across tiles.
    const meshes = [], point = new T.Vector3();
    for (let row = 0; row < nz; row += tile) {
      for (let col = 0; col < nx; col += tile) {
        const lastRow = Math.min(row + tile, nz), lastCol = Math.min(col + tile, nx);
        const tileIndices = [];
        for (let j = row; j < lastRow; j++) {
          const first = (j * nx + col) * 6;
          tileIndices.push(...indices.slice(first, first + (lastCol - col) * 6));
        }
        const geometry = new T.BufferGeometry();
        for (const [name, attribute] of Object.entries(terrain.attributes)) geometry.setAttribute(name, attribute);
        geometry.setIndex(tileIndices);
        const bounds = new T.Box3();
        for (let j = row; j <= lastRow; j++) {
          for (let i = col; i <= lastCol; i++) {
            point.fromBufferAttribute(terrain.attributes.position, j * (nx + 1) + i);
            bounds.expandByPoint(point);
          }
        }
        geometry.boundingBox = bounds;
        geometry.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
        meshes.push(mount(geometry));
      }
    }
    return meshes;
  }
  if (mobile) {
    mountTiles(72);
    return;
  }
  const land = mount(terrain);
  markForWaterReflection(land, false);
  let reflectionTiles;
  reflectionTerrainVariants.push(enabled => {
    if (enabled && !reflectionTiles) {
      reflectionTiles = mountTiles(144);
      for (const tile of reflectionTiles) tile.layers.set(REFLECTION_LAYER);
    }
    if (enabled) land.layers.disable(REFLECTION_LAYER);
    else land.layers.enable(REFLECTION_LAYER);
    for (const tile of reflectionTiles ?? []) tile.visible = enabled;
  });
  }
  const rainWetUniforms = { uRainIntensity: atmosphere.uniforms.uRainStrength };
  applyGenshinRainWetness(surfaces.rockMaterial, rainWetUniforms);
  applyGenshinRainWetness(surfaces.woodMaterial, rainWetUniforms);
  applyGenshinRainWetness(surfaces.barkMaterial, rainWetUniforms);
  applyGenshinRainWetness(surfaces.groundMaterial, rainWetUniforms);
  addLand(-flank * step, flank * 2, scene);
  addLand(flank * step, southRows, scene);

  const farRidges = createFarRidges(atmosphere.uniforms);
  markForWaterReflection(farRidges);
  scene.add(farRidges);

  const vegetation = addVegetation(
    T,
    scene,
    {
      ground: landscapeHeight, nearPath, bankDistance, riverHalfWidth, spawn, seat, riverX, rng,
      chime: trailMoments.chime, landBounds,
    },
    { atlas, barkMaterial: surfaces.barkMaterial, tracked, colliders, mobile, useMsaa: grade.getTargetStats().msaa >= 2, atmosphereUniforms: atmosphere.uniforms, frost:surfaces.frost, realmClearance },
  );
  const batches = new Map();
  function batch(key, geo, mat) {
    batches.set(key, { geo, mat, entries: [] });
  }
  function put(key, x, y, z, sx, sy, sz, ry, tint, rz = 0) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, ry, rz);
    dummy.updateMatrix();
    batches.get(key).entries.push([dummy.matrix.clone(), new T.Color(tint)]);
  }
  const rockGeo = mergeVertices(new T.IcosahedronGeometry(1, mobile ? 1 : 2), 0.0001),
    rockPos = rockGeo.attributes.position,
    rockColors = [];
  const slate = new T.Color("#87929a"),
    lichen = new T.Color("#9b9d6f");
  for (let i = 0; i < rockPos.count; i++) {
    const x = rockPos.getX(i),
      y = rockPos.getY(i),
      z = rockPos.getZ(i);
    const distortion =
      1 + 0.11 * Math.sin(x * 8 + z * 7) + 0.055 * Math.sin(y * 17 - x * 8);
    rockPos.setXYZ(
      i,
      x * distortion + y * 0.15,
      y * distortion + 0.045 * Math.sin(x * 5.2 + z * 9.3),
      z * distortion,
    );
    color
      .copy(slate)
      .lerp(lichen, clamp((y - 0.02) * 0.87 + (distortion - 0.92) * 2.0, 0, 0.78));
    rockColors.push(color.r, color.g, color.b);
  }
  rockGeo.setAttribute("color", new T.Float32BufferAttribute(rockColors, 3));
  rockGeo.computeVertexNormals();
  batch("rockA", rockGeo, surfaces.rockMaterial);
  batch("rockB", rockGeo, surfaces.rockMaterial);
  batch("rockC", rockGeo, surfaces.rockMaterial);
  batch("seatRock", rockGeo, surfaces.rockMaterial);
  let rockVariant = 0;
  function putRock(x, y, z, sx, sy, sz, ry, tint, rz = 0) {
    const key = ["rockA", "rockB", "rockC"][rockVariant++ % 3];
    const radius = Math.max(sx, sz) * .65;
    if (realmClearance(x, z, radius) || tarotStandClearance(x, z, 2.5 + radius) || gardenClearance(x, z, radius) ||
        corridorArtClearance(x, z, radius) ||
        (radius > .26 && gardenSightClearance(x, z, radius))) return false;
    put(key, x, y, z, sx, sy, sz, ry, tint, rz);
    return true;
  }
  function sightDistance(x, z, ax, az) {
    const dx = bridgeX - ax,
      dz = bridgeZ - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  }
  for (let i = 0; i < 980; i++) {
    const z = (rand() - 0.5) * 135,
      x = i < 620 ? riverX(z) + (rand() - 0.5) * 17 : (rand() - 0.5) * 153;
    if (
      nearPath(x, z) < 2.2 ||
      Math.hypot(x - seat.x, z - seat.z) < 4 ||
      bankDistance(x, z) < -1.1 ||
      Math.min(sightDistance(x, z, -42, 29), sightDistance(x, z, -24, 23)) < 2.4
    )
      continue;
    const s = 0.13 + rand() ** 2 * 1.4,
      y = ground(x, z);
    const placed = putRock(
      x,
      y - s * 0.04,
      z,
      s * (1.1 + rand() * 0.5),
      s * 0.65,
      s,
      rand() * 6.28,
      bankDistance(x, z) < 0.6 ? "#a1afa9" : "#c4c1b0",
    );
    if (placed && s > 0.9) colliders.push([x, z, s * 0.76]);
  }
  // A recognisable split boulder marks the return from the creek.
  for (const [x, z, s, rot] of [
    [-15, 35.6, 2.15, 0.7],
    [-17.25, 36.3, 1.65, -0.4],
  ]) {
    putRock(
      x,
      ground(x, z) + s * 0.35,
      z,
      s,
      s * 0.9,
      s * 0.7,
      rot,
      "#aaa98e",
    );
    colliders.push([x, z, s * 0.72]);
  }
  put(
    "seatRock",
    seat.x,
    ground(seat.x, seat.z) + 0.12,
    seat.z,
    1.65,
    0.42,
    1.18,
    0.5,
    "#ccc5a8",
  );
  colliders.push([seat.x, seat.z, 1.06]);
  // A low cairn sits beyond the footpath at the exposed bend on the north ridge.
  const cairnX = -14.9,
    cairnZ = -39.3,
    cairnY = ground(cairnX, cairnZ);
  for (const [x, y, z, width, height, depth, rotation, tint] of [
    [0, 0.14, 0, 0.77, 0.33, 0.63, 0.22, "#a2a58c"],
    [-0.12, 0.50, 0.05, 0.58, 0.22, 0.46, 1.4, "#979889"],
    [0.04, 0.79, -0.04, 0.40, 0.17, 0.37, -0.4, "#b1ab97"],
    [0.02, 1.02, -0.12, 0.23, 0.13, 0.19, 1.3, "#b2a98f"],
  ]) {
    putRock(cairnX + x, cairnY + y, cairnZ + z, width, height, depth, rotation, tint);
  }
  for (let i = 0; i < 620; i++) {
    const z = -40 + rand() * 116,
      x = riverX(z) + (rand() - 0.5) * 6.1,
      s = 0.045 + rand() * 0.14;
    putRock(
      x,
      ground(x, z) + s * 0.32,
      z,
      s * 1.5,
      s * 0.7,
      s,
      rand() * 6.28,
      ["#a4a893", "#84988f", "#b0b29b"][i % 3],
    );
  }

  // Two bends expose the same tilted geological strata at different scales.
  // Heights step down into the creek, leaving its shallow inlet and trail clear.
  batch("slate shelf", makeSlateShelf(), surfaces.rockMaterial);
  for (const [z, across, width, height, depth, angle, tint] of [
    [4.8, 7.0, 4.7, 2.7, 2.4, 0.51, "#a5a6ae"],
    [6.0, 6.1, 3.5, 1.8, 1.8, 0.46, "#9d9c9a"],
    [5.1, 5.1, 2.75, 1.16, 1.3, 0.46, "#a9a5a2"],
    [3.6, 4.0, 1.8, 0.60, 1.2, 0.56, "#8e9d9f"],
    [7.5, 6.3, 2.6, 1.30, 1.6, 0.74, "#a0a6a5"],
    [16.2, 4.7, 1.65, 0.50, 0.85, 0.45, "#a7a8aa"],
    [18.8, 5.2, 2.45, 0.72, 1.23, 0.52, "#a8a3a0"],
    [21.1, 4.5, 2.67, 0.76, 1.45, 0.52, "#a2a8aa"],
    [21.5, 6.3, 3.0, 1.35, 1.42, 0.42, "#a39a91"],
    [23.2, 5.1, 1.70, 0.73, 0.92, 0.53, "#9b9ea0"],
  ]) {
    const x = riverX(z) + riverHalfWidth(z) + across - 3.36;
    put("slate shelf", x, ground(x, z) - height * 0.08, z, width, height, depth, angle, tint);
    if (height > 0.8) {
      for (const part of [-0.52, 0, 0.52]) {
        colliders.push([
          x + width * part * Math.cos(angle),
          z - width * part * Math.sin(angle),
          depth * 0.9,
        ]);
      }
    }
  }
  const shoreline = rng(4921);
  for (let i = 0; i < (mobile ? 110 : 225); i++) {
    const z = -30 + 65 * shoreline();
    const side = shoreline() > 0.51 ? 1 : -1;
    const x = riverX(z) + side * (riverHalfWidth(z) - 0.46 + shoreline() * 2.3);
    const patch = 0.55 * Math.sin(z * 0.81 + side * 2) + 0.30 * Math.cos(z * 0.47);
    if (nearPath(x, z) < 1.4 || patch < -0.12) continue;
    const scale = 0.070 + 0.31 * shoreline() ** 2;
    put("slate shelf", x, ground(x, z) + 0.015, z,
      scale, scale * 0.56, scale * 0.63,
      0.55 + shoreline() * Math.PI, ["#bcb4a3", "#9a9da2", "#a89a86"][i % 3]);
  }

  const plankGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.06),
    trailParts = new Map();
  const ropeGeos = [];
  function beam(x, y, z, w, h, d, mat, rotation = 0, roll = 0, pitch = 0) {
    const geo = plankGeo.clone();
    if (mat === wood) {
      // Grain runs along each timber. Give adjacent boards different portions of the tile.
      const { position, uv } = geo.attributes;
      const lengthAxis = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
      const offsetX = Math.sin(x * 1.93 + y * 2.7 + z * 3.81);
      const offsetY = Math.cos(x * 3.74 - y * 1.4 + z * 1.01);
      for (let i = 0; i < uv.count; i++) {
        const bx = position.getX(i) * w, by = position.getY(i) * h, bz = position.getZ(i) * d;
        const length = lengthAxis === 0 ? bx : lengthAxis === 1 ? by : bz;
        const cross = lengthAxis === 0 ? by + bz : lengthAxis === 1 ? bx + bz : bx + by;
        uv.setXY(i, length * .33 + offsetX, cross * 1.21 + offsetY);
      }
    }
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(pitch, rotation, roll);
    dummy.updateMatrix();
    geo.applyMatrix4(dummy.matrix);
    if (!trailParts.has(mat)) trailParts.set(mat, []);
    trailParts.get(mat).push(geo);
  }
  function brace(ax, ay, az, bx, by, bz, width, mat) {
    const axis = new T.Vector3(bx - ax, by - ay, bz - az);
    const geo = plankGeo.clone();
    dummy.position.set((ax + bx) * .5, (ay + by) * .5, (az + bz) * .5);
    dummy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.clone().normalize());
    dummy.scale.set(width, axis.length(), width);
    dummy.updateMatrix();
    geo.applyMatrix4(dummy.matrix);
    if (!trailParts.has(mat)) trailParts.set(mat, []);
    trailParts.get(mat).push(geo);
  }
  function ropeSpan(ax, ay, az, bx, by, bz, sag = 0.16, radius = 0.025) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12;
      pts.push(new T.Vector3(
        ax + (bx - ax) * u,
        ay + (by - ay) * u - sag * Math.sin(u * Math.PI),
        az + (bz - az) * u,
      ));
    }
    ropeGeos.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 14, radius, 5, false));
  }
  const wood = surfaces.woodMaterial,
    post = surfaces.barkMaterial;
  const metal = new T.MeshStandardMaterial({
    color: "#40515a",
    roughness: 0.64,
    metalness: 0.35,
  });
  const amberGlass = new T.MeshStandardMaterial({
    color: "#fff0bb",
    emissive: "#ffab54",
    emissiveIntensity: 3.65,
    roughness: 0.31,
  });
  const slabGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
  const slabPos = slabGeo.attributes.position;
  const slabColors = [];
  for (let i = 0; i < slabPos.count; i++) {
    const sx = slabPos.getX(i), sy = slabPos.getY(i), sz = slabPos.getZ(i);
    const n = 1 + 0.045 * Math.sin(sx * 7.1 + sz * 5.3) + 0.025 * Math.cos(sy * 9.0);
    slabPos.setXYZ(i, sx * n, sy, sz * n);
    const shade = 0.84 + 0.12 * (sy + 0.5);
    slabColors.push(shade * 0.96, shade * 0.99, shade);
  }
  slabGeo.setAttribute("color", new T.Float32BufferAttribute(slabColors, 3));
  slabGeo.computeVertexNormals();
  batch("stoneSlabs", slabGeo, surfaces.rockMaterial);

  const lanternMounts = [];
  function lantern(x, y, z, size) {
    const mount = new T.Group();
    mount.position.set(x, y, z);
    mount.scale.setScalar(size);
    scene.add(mount);
    const addPart = (px, py, pz, w, h, d, mat) => {
      const m = new T.Mesh(plankGeo, mat);
      m.position.set(px, py, pz);
      m.scale.set(w, h, d);
      m.castShadow = true;
      mount.add(m);
    };
    addPart(0, 0, 0, .21, .27, .21, amberGlass);
    addPart(0, -.16, 0, .32, .075, .32, metal);
    addPart(0, .16, 0, .34, .057, .34, metal);
    addPart(0, .205, 0, .26, .045, .26, metal);
    for (const dx of [-.117, .117]) for (const dz of [-.117, .117]) {
      addPart(dx, 0, dz, .024, .29, .024, metal);
    }
    mount.name = "trail lantern";
    freezeLocalTransform(mount);
    mergeRigidParts(mount, mount.children.slice(), tracked);
    lanternMounts.push(mount);
  }
  const lamps = [];
  for (const [z, side, scale] of [[9.95, -1, .92], [15.6, 1, 1.13], [23.8, -1, 1.10],
    [26.8, 1, .85], [-18.9, 1, .89]]) {
    const x = riverX(z) + side * (riverHalfWidth(z) + .68);
    const y = ground(x, z), lx = x - side * .38 * scale;
    beam(x, y + .73 * scale, z, .14, 1.48 * scale, .14, post);
    beam(lx, y + 1.44 * scale, z, .89 * scale, .085, .11, wood);
    brace(x, y + 1.12 * scale, z, lx, y + 1.44 * scale, z, .061, wood);
    beam(lx, y + 1.31 * scale, z, .030, .22 * scale, .027, metal);
    lantern(lx, y + 1.10 * scale, z, scale);
    if (z === 15.6 || z === 23.8) lamps.push([lx, y + 1.10 * scale, z, 12]);
  }
  for (const [x, y, z, intensity] of lamps) {
    registerLamp(scene, `entry:${z}`, [x, y, z], "#ffac58", 6, intensity);
  }
  const prevBridgeCount = scene.children.length;
  const gardenBridge = buildGardenBridge(scene, surfaces, { wood, post, metal, amberGlass }, colliders, registerLamp, tracked);
  for (let i = prevBridgeCount; i < scene.children.length; i++) {
    markForWaterReflection(scene.children[i]);
  }
  function sign(x, z, angle, labels) {
    const y = ground(x, z);
    beam(x, y + 1.08, z, 0.18, 2.24, 0.17, post);
    // Stone plinth at post base + miniature pitched timber gable roof
    put("stoneSlabs", x, y + 0.08, z, 0.44, 0.22, 0.44, angle, "#969e9c");
    const roofY = y + 2.22;
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    for (const pitchSign of [-1, 1]) {
      const rx = x + cosA * pitchSign * 0.15;
      const rz = z - sinA * pitchSign * 0.15;
      beam(rx, roofY, rz, 0.36, 0.055, 0.62, wood, angle, pitchSign * 0.45);
    }
    beam(x, roofY + 0.11, z, 0.09, 0.07, 0.64, post, angle);

    labels.forEach((label, i) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 96;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = i ? "#4b382c" : "#544235";
      ctx.fillRect(0, 0, 512, 96);
      for (let k = 0; k < 60; k++) {
        ctx.strokeStyle = `rgba(24,16,11,${0.04 + rand() * 0.14})`;
        ctx.beginPath();
        ctx.moveTo(0, rand() * 96);
        ctx.bezierCurveTo(150, rand() * 96, 280, rand() * 96, 512, rand() * 96);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(232,208,168,0.28)";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 496, 80);
      for (const boltX of [28, 484]) {
        ctx.fillStyle = "#2b2823";
        ctx.beginPath();
        ctx.arc(boltX, 48, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#b29e7e";
        ctx.fillRect(boltX - 2, 45, 4, 1.5);
      }
      ctx.fillStyle = "#ddceb2";
      ctx.font = 'bold 45px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 256, 49);
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      tracked.add(texture);
      const mesh = new T.Mesh(
        new RoundedBoxGeometry(2.3, 0.44, 0.12, 2, 0.03),
        new T.MeshStandardMaterial({ map: texture, roughness: 0.9 }),
      );
      mesh.rotation.y = angle;
      mesh.position.set(
        x + Math.sin(angle) * 0.22,
        y + 1.88 - i * 0.48,
        z + Math.cos(angle) * 0.22,
      );
      mesh.castShadow = true;
      freezeLocalTransform(mesh);
      scene.add(mesh);
    });
    colliders.push([x, z, 0.29]);
  }
  sign(-36.5, 23.6, -1, ["← 观景坡", "镜水湾 →"]);
  sign(bridgeX + 9.5, bridgeZ - 2.6, -1.4, ["观景坡 ↗"]);
  sign(seat.x + 2.4, seat.z - 2.2, -0.75, ["观景石"]);

  // Trail stone steps on steeper climbs & creek approaches (zero collision, flush to ground)
  const stepTints = ["#969d9e", "#8f948e", "#a4a297", "#8a9596"];
  let stepIdx = 0;
  for (const route of paths) {
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const tx = dx / len, tz = dz / len;
      const count = Math.floor(len / 1.05);
      const yaw = Math.atan2(tx, tz);
      for (let k = 1; k < count; k++) {
        const x = ax + tx * k * 1.05 + (rand() - 0.5) * 0.18;
        const z = az + tz * k * 1.05 + (rand() - 0.5) * 0.18;
        if (bridgeDeck(x, z) !== null || onFishingDeck(x, z) || bankDistance(x, z) < 0.18) continue;
        const y0 = ground(x - tx * 0.55, z - tz * 0.55);
        const y1 = ground(x + tx * 0.55, z + tz * 0.55);
        const slope = Math.abs(y1 - y0) / 1.1;
        const nearCrossing = Math.abs(x - bridgeX) < 10.5 && Math.abs(z - bridgeZ) < 3.2;
        const nearDock = Math.hypot(x - fishingSpot.x, z - fishingSpot.z) < 4.5;
        if (slope < 0.135 && !nearCrossing && !nearDock) continue;
        const y = ground(x, z);
        const pitch = clamp(-Math.atan2(y1 - y0, 1.1) * 0.55, -0.28, 0.28);
        dummy.position.set(x, y + 0.008, z);
        dummy.rotation.set(pitch, yaw + (rand() - 0.5) * 0.18, 0, "YXZ");
        dummy.scale.set(0.96 + rand() * 0.24, 0.072, 0.52 + rand() * 0.14);
        const tint = stepTints[stepIdx++ % stepTints.length];
        if (corridorArtClearance(x, z, .35)) continue;
        dummy.updateMatrix();
        batches.get("stoneSlabs").entries.push([
          dummy.matrix.clone(),
          new T.Color(tint),
        ]);
      }
    }
  }

  // Timber post & rope guardrails along steep overlook bend and creek-side fishing path
  function buildTrailGuardrail(points, offsetSide) {
    const posts = [];
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i];
      const [nx, nz] = points[Math.min(points.length - 1, i + 1)];
      const [bx, bz] = points[Math.max(0, i - 1)];
      const tx = nx - bx, tz = nz - bz;
      const len = Math.max(0.01, Math.hypot(tx, tz));
      const rx = px - (tz / len) * offsetSide;
      const rz = pz + (tx / len) * offsetSide;
      if (bankDistance(rx, rz) < 0.15) continue;
      const ry = ground(rx, rz);
      beam(rx, ry + 0.42, rz, 0.12, 1.05, 0.12, post);
      beam(rx, ry + 0.96, rz, 0.15, 0.06, 0.15, wood);
      colliders.push([rx, rz, 0.28]);
      posts.push([rx, ry + 0.84, rz]);
    }
    for (let i = 1; i < posts.length; i++) {
      const [ax, , az] = posts[i - 1], [bx, , bz] = posts[i];
      const span = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(span / 0.48));
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        colliders.push([ax + (bx - ax) * f, az + (bz - az) * f, 0.26]);
      }
      ropeSpan(...posts[i - 1], ...posts[i], 0.12, 0.022);
    }
  }
  buildTrailGuardrail([[27.5, -21.8], [30.4, -24.8], [33.5, -28.8], [36.2, -32.4]], -1.85);
  buildTrailGuardrail([[-6.9, -13.5], [-7.4, -16.2], [-7.8, -18.8]], 1.65);

  for (const rope of ropeGeos) {
    trailParts.get(wood).push(rope.toNonIndexed());
    rope.dispose();
  }

  for (const [mat, geos] of trailParts) {
    const merged = mergeGeometries(geos);
    const mesh = new T.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    freezeWorldTransform(mesh);
    geos.forEach((g) => g.dispose());
  }
  plankGeo.dispose();
  const batchMeshes = new Map();
  const frustumCompactors = [];
  for (const [key, group] of batches) {
    const inst = new T.InstancedMesh(
      group.geo,
      group.mat,
      group.entries.length,
    );
    group.entries.forEach(([m, c], i) => {
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, c);
    });
    inst.castShadow = key !== "pegs";
    inst.name = key;
    inst.receiveShadow = true;
    scene.add(inst);
    freezeWorldTransform(inst);
    batchMeshes.set(key, inst);
    if (group.entries.length >= 20) {
      frustumCompactors.push(new InstancedFrustumCompactor(inst, 2.8, 125));
    }
  }
  const stumpSpecs = [
    [-39, 34.7, 0.92, 0.4],
    [-26, 34.35, 0.85, 2.1],
    [-10.4, 21.5, 0.78, -0.8],
    [-6.2, -16.4, 0.88, 1.3],
    [13.4, -18.5, 0.95, 2.8],
    [-22.5, -35.8, 0.82, -1.6],
  ];
  for (const [sx, sz, sc] of stumpSpecs) colliders.push([sx, sz, 0.62 * sc]);
  let disposed = false;
  let socialWorld, captureInProgress = false;
  const cancelModelSubscriptions = [];
  function collectResources() {
    scene.traverse(object => {
      for (let node = object; node; node = node.parent) if (node.userData.socialOwned) return;
      if (object.geometry) tracked.add(object.geometry);
      if (object.isInstancedMesh) tracked.add(object);
      for (const material of [object.material, object.customDepthMaterial, object.customDistanceMaterial].flat()) {
        if (!material) continue;
        tracked.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) tracked.add(value);
      }
    });
  }
  let collectQueued = false;
  function scheduleCollectResources() {
    if (collectQueued || disposed) return;
    collectQueued = true;
    queueMicrotask(() => {
      collectQueued = false;
      if (!disposed) collectResources();
    });
  }
  const shaderWarmQueue = new Set();
  let shaderWarmQueued = false;
  let firstWorldRendered = false;
  function warmShaders(target = scene) {
    if (disposed || typeof renderer.compileAsync !== "function") return;
    shaderWarmQueue.add(target || scene);
    if (shadowDepthWarmup.enabled && !firstWorldRendered) return;
    shadowDepthWarmup.queue(target || scene);
    if (shaderWarmQueued) return;
    shaderWarmQueued = true;
    const run = () => {
      shaderWarmQueued = false;
      if (disposed) {
        shaderWarmQueue.clear();
        return;
      }
      const next = shaderWarmQueue.values().next().value;
      if (!next) return;
      shaderWarmQueue.delete(next);
      const task = next === scene
        ? prewarmValleyPipelines(renderer, scene, camera)
        : renderer.compileAsync(next, camera, scene);
      Promise.resolve(task).catch(() => {}).finally(() => {
        if (!disposed && shaderWarmQueue.size) warmShaders(shaderWarmQueue.values().next().value);
      });
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 120 });
    else setTimeout(run, 16);
  }
  function loadModels(upgrade) {
    cancelModelSubscriptions.push(onModelsReady(models => {
      if (disposed) return;
      upgrade(models);
      scheduleCollectResources();
      warmShaders();
    }));
  }
  loadModels(({ scenes, geo }) => {
    if (disposed) return;
    if (scenes?.traveler_v2_cloak || scenes?.traveler_v2_hood || scenes?.traveler_v2_lantern) {
      globalThis.__VALLEY_TRAVELER_V2_MODELS__ = scenes;
    }
    const simplifier = mobile ? new SimplifyModifier() : null;
    const swapBatch = (key, nextGeo) => {
      const mesh = batchMeshes.get(key);
      if (!mesh) return;
      const previous = mesh.geometry;
      if (simplifier) {
        const indexed = mergeVertices(nextGeo);
        mesh.geometry = simplifier.modify(indexed, Math.max(0, indexed.attributes.position.count - 44));
        indexed.dispose();
      } else {
        mesh.geometry = nextGeo.clone();
      }
      // The procedural fallback can be shared by other batches until they swap.
      tracked.add(previous);
      mesh.computeBoundingSphere();
    };
    swapBatch("rockA", geo.rockBoulderA);
    swapBatch("rockB", geo.rockBoulderB);
    swapBatch("rockC", geo.rockBoulderC);
    swapBatch("seatRock", geo.seatRock);

    const prevSceneCount = scene.children.length;
    instanceLanterns(scene, lanternMounts, scenes.lantern, amberGlass);
    for (let i = prevSceneCount; i < scene.children.length; i++) {
      markForWaterReflection(scene.children[i]);
    }
    for (const mount of lanternMounts) mount.removeFromParent();
    lanternMounts.length = 0;

    const stumpGeo = geo.treeStump.clone();
    const stumps = new T.InstancedMesh(stumpGeo, surfaces.barkMaterial, stumpSpecs.length);
    stumpSpecs.forEach(([sx, sz, sc, yaw], idx) => {
      dummy.position.set(sx, ground(sx, sz), sz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      stumps.setMatrixAt(idx, dummy.matrix);
      stumps.setColorAt(idx, new T.Color("#b4aa97"));
    });
    stumps.castShadow = true;
    stumps.receiveShadow = true;
    scene.add(stumps);
    freezeWorldTransform(stumps);
    renderer.shadowMap.needsUpdate = true;
  });
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const valleyRituals = addValleyRituals(scene, options.save, calmMotion);
  const lanternBottle = addLanternBottle(scene, options.save, tracked, lightPool);
  const residentLife = addResidents(scene, tracked, calmMotion);
  const forageCamp = addForageCamp(scene, options.save, tracked, surfaces, calmMotion, makeCard, lightPool);
  const garden = addGardenArtistry(scene, { track: tracked, colliders, surfaces, reducedMotion, onKnock: options.onBambooKnock, lightPool });
  loadModels(({ scenes }) => {
    gardenBridge.setPostModel(scenes.garden_bridge_post);
    residentLife.setModels(scenes);
    forageCamp.setModels(scenes);
    garden.setLanternModel(scenes.garden_stone_lantern);
  });
  const mountMaples = createGardenMaples(surfaces, tracked, reducedMotion);
  const northLeaves = new T.Group();
  scene.add(northLeaves);
  const northMaples = mountMaples(scene, northLeaves, colliders, z => z >= 0 && z < 72);
  const soundConches = addSoundConches(scene, tracked, calmMotion);
  const meteorGeometry = new T.BufferGeometry();
  meteorGeometry.setAttribute("position", new T.Float32BufferAttribute([-4.6, 0, 0, .16, .11, 0, .41, 0, 0, .16, -.11, 0], 3));
  meteorGeometry.setAttribute("color", new T.Float32BufferAttribute([1,.79,.47,0, 1,.89,.65,.95, 1,1,.94,1, 1,.89,.65,.95], 4));
  meteorGeometry.setIndex([0, 2, 1, 0, 3, 2]);
  tracked.add(meteorGeometry);
  const meteors = Array.from({ length: 6 }, () => {
    const material = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false,
      side: T.DoubleSide, toneMapped: false });
    const mesh = new T.Mesh(meteorGeometry, material), root = new T.Group();
    tracked.add(material);
    mesh.rotation.z = -.34;
    root.add(mesh);
    root.visible = false;
    scene.add(root);
    return { root, material, origin: new T.Vector3(), velocity: new T.Vector3(), born: -Infinity };
  });
  const meteorDirection = new T.Vector3(), meteorRight = new T.Vector3();
  let meteorCursor = 0, meteorNext = 16, calendarCheck = -Infinity, newYear = false;
  function triggerMeteor(time, centered = false) {
    if (calmMotion.matches) return false;
    const meteor = meteors[meteorCursor++ % meteors.length];
    camera.getWorldDirection(meteorDirection);
    if (centered) meteorDirection.y += .13;
    else meteorDirection.y = Math.max(.23, meteorDirection.y + .27);
    meteorDirection.normalize();
    meteorRight.setFromMatrixColumn(camera.matrixWorld, 0);
    meteor.origin.copy(camera.position).addScaledVector(meteorDirection, centered ? 62 : 86)
      .addScaledVector(meteorRight, centered ? -6 : (Math.random() - .64) * 45);
    meteor.velocity.copy(meteorRight).multiplyScalar(18);
    meteor.velocity.y -= 6;
    meteor.root.quaternion.copy(camera.quaternion);
    meteor.root.position.copy(meteor.origin);
    meteor.root.visible = true;
    meteor.born = time;
    return true;
  }
  function updateMeteors(time, sky) {
    if (time >= calendarCheck) { newYear = isNewYearWindow(); calendarCheck = time + 45; }
    if (time >= meteorNext) {
      const clear = weather.current !== "rain" && weather.current !== "thunder" && weather.current !== "fog";
      const available = (newYear && (sky === "dusk" || sky === "twilight")) || (sky === "twilight" && clear);
      if (available && triggerMeteor(time)) meteorNext = time + 27 + Math.random() * 31;
      else meteorNext = time + 4;
    }
    for (const meteor of meteors) {
      const age = time - meteor.born;
      meteor.root.visible = !calmMotion.matches && age >= 0 && age < 1.32;
      if (!meteor.root.visible) continue;
      meteor.root.position.copy(meteor.origin).addScaledVector(meteor.velocity, age);
      meteor.material.opacity = Math.min(1, .28 + age * 5) * Math.max(0, 1 - (age / 1.32) ** 2);
    }
  }
  const dandelions = addDandelions(scene, tracked, calmMotion, mobile);
  const fishing = addFishing(scene, surfaces.woodMaterial, camera, surfaces.barkMaterial, loadModels, tracked, colliders);
  const water = surfaces.water(scene, lamps);
  tracked.add(addWoodlandDetails(scene, surfaces.barkMaterial, colliders, loadModels, tracked, undefined, mobile));
  const updateRavine = addRavine(scene, surfaces.rockMaterial, colliders, atmosphere.uniforms, mobile);
  for (let i = colliders.length - 1; i >= 0; i--) {
    const [x,z,radius] = colliders[i];
    if (realmClearance(x,z,radius)) colliders.splice(i,1);
  }
  const mainWorldGroup = new T.Group();
  let secretRealm, realmLoading, realmModels;
  function loadSecretRealm(callbacks) {
    if (realmLoading) return realmLoading;
    preloadModels({ realm: true }).then(({ scenes }) => {
      realmModels = scenes;
      if (!disposed && secretRealm) {
        secretRealm.setModels(scenes);
        scheduleCollectResources();
      }
    }).catch(error => console.warn("Realm models unavailable", error));
    return realmLoading = import("./secret-realm-level.js").then(({ createSecretRealmSystem }) => {
      if (disposed) return null;
      secretRealm = createSecretRealmSystem({ scene, mainWorldGroup, models: realmModels, ...callbacks });
      return secretRealm;
    }).catch(error => {
      realmLoading = null;
      throw error;
    });
  }
  const updateRealms = addSecretRealms(scene, surfaces, options.save, tracked, calmMotion, colliders);
  const updateMist = addCreekMist(scene, mobile, atmosphere.uniforms);
  const sunShafts = addSunShafts(scene, mobile, atmosphere.uniforms);
  const moments = addTrailMoments(T, scene, { ground, tracked });
  let gardenCorridor, gardenReturn, bridgeReturn, ecology, updateWetland, southValley, lakeMaples;
  let moonLakePrototype = false;
  let deferredEnabled = false;
  let deferredStartedAt = null, stage2Ms = null;
  function zoneGroups(id) {
    const bodyGroup = new T.Group(), detailFxGroup = new T.Group();
    bodyGroup.name = `${id} body`;
    detailFxGroup.name = `${id} details`;
    scene.add(bodyGroup, detailFxGroup);
    return { bodyGroup, detailFxGroup, setLod(level) {
      bodyGroup.visible = level !== "LOD2";
      detailFxGroup.visible = level === "LOD0";
      renderer.shadowMap.needsUpdate = true;
    } };
  }
  const gorge = zoneGroups("bamboo-gorge"), lake = zoneGroups("moon-lake"), bridge = zoneGroups("bridge-corridor");
  const proxies = createZoneProxies(tracked);
  scene.add(proxies.bamboo, proxies.moon);
  const colliderGroups = new WeakMap();
  function mountSlice(group, mount) {
    const firstCollider = colliders.length;
    mount();
    if (colliders.length > firstCollider) {
      const added = colliders.slice(firstCollider);
      if (group) for (const collider of added) colliderGroups.set(collider, group);
      options.onDeferredColliders?.(added);
    }
    if (!group || group.visible) renderer.shadowMap.needsUpdate = true;
  }
  function mountLandmarkSlice(group, mount) {
    const prevCount = group ? group.children.length : 0;
    mountSlice(group, mount);
    if (group) {
      for (let i = prevCount; i < group.children.length; i++) {
        markForWaterReflection(group.children[i]);
      }
    }
  }
  function meadow(slice, group) {
    const added = vegetation.mountMeadow(slice);
    if (group) group.add(...added);
    mirror?.addSkipMeshes(added);
  }
  const nearLamp = zone => (root, id, offset, color, distance, intensity) =>
    registerAttachedLight(lightPool, root, id, offset, color, distance,
      () => zone.detailFxGroup.visible ? intensity * atmosphere.uniforms.uLampScale.value : 0);
  const bridgeMaples = mountMaples(scene, bridge.detailFxGroup, colliders, z => z < 0);
  const streamer = new ZoneStreamer({
    "north-camp": {
      setLod: level => { northLeaves.visible = level === "LOD0"; },
      isActiveForUpdate: () => true,
    },
    "bridge-corridor": {
      ...bridge,
      mountDetails() {
        mountSlice(bridge.bodyGroup, () => {
          bridgeReturn = addGardenReturn(bridge.bodyGroup, surfaces, { amberGlass }, colliders,
            registerLamp, tracked, reducedMotion, z => z < 25);
        });
        warmShaders(bridge.bodyGroup);
        return [() => { bridgeMaples.mountDetails(); warmShaders(bridge.detailFxGroup); }];
      },
    },
    "bamboo-gorge": {
      ...gorge, proxy: proxies.bamboo,
      canEnter: (x, z) => x >= -11 || (z >= 32 && Math.hypot(x + 33, z - 25) > 18),
      mount() {
        mountSlice(gorge.bodyGroup, () => {
          gardenCorridor = addGardenCorridor(gorge.bodyGroup, surfaces, { amberGlass }, colliders,
            nearLamp(gorge), tracked, reducedMotion, mobile);
        });
        warmShaders(gorge.bodyGroup);
        return [
          ...gardenCorridor.bambooSlices,
          () => mountSlice(gorge.bodyGroup, gardenCorridor.mountGorge),
          () => { meadow("mid-south"); },
          () => { meadow("close-south"); },
          () => {
            mountSlice(gorge.bodyGroup, () => {
              gardenReturn = addGardenReturn(gorge.bodyGroup, surfaces, { amberGlass }, colliders,
                nearLamp(gorge), tracked, reducedMotion, z => z >= 25);
            });
            warmShaders(gorge.bodyGroup);
          },
        ];
      },
      mountDetails() {
        updateWetland = addWetland(gorge.detailFxGroup, mobile, loadModels);
        warmShaders(gorge.detailFxGroup);
      },
    },
    "moon-lake": {
      ...lake, proxy: proxies.moon,
      mount() {
        mountSlice(lake.bodyGroup, () => {
          southValley = addSouthValley(lake.bodyGroup, { tracked, surfaces, amberGlass, mobile, atmosphere, loadModels,
            colliders, registerLamp: nearLamp(lake), detailFxGroup: lake.detailFxGroup });
          southValley.setTier(activeTier);
          if (moonLakePrototype) southValley.setStaticBatchEnabled(true);
        });
        warmShaders(lake.bodyGroup);
        return [
          () => { mountLandmarkSlice(lake.bodyGroup, southValley.mountPavilionBody); warmShaders(lake.bodyGroup); },
          () => mountLandmarkSlice(lake.bodyGroup, southValley.mountPavilionRoof),
          () => { mountLandmarkSlice(lake.bodyGroup, southValley.mountLanding); warmShaders(lake.bodyGroup); },
          () => mountLandmarkSlice(lake.bodyGroup, southValley.mountLakeGrove),
          () => mountLandmarkSlice(lake.bodyGroup, southValley.mountPagoda),
          () => mountLandmarkSlice(lake.bodyGroup, southValley.mountPagodaDetails),
          () => mountSlice(lake.bodyGroup, () => {
            lakeMaples = mountMaples(lake.bodyGroup, lake.detailFxGroup, colliders, z => z >= 72);
          }),
          () => { meadow("mid-lake"); warmShaders(lake.bodyGroup); },
          () => { meadow("close-lake-north"); },
          () => { meadow("close-lake-south"); },
        ];
      },
      mountDetails() {
        southValley.mountPavilionEffects();
        warmShaders(lake.detailFxGroup);
        return [
          () => { southValley.mountLakeWetland(); warmShaders(lake.detailFxGroup); },
          () => { southValley.mountLakeMist(); warmShaders(lake.detailFxGroup); },
          () => { southValley.mountLakeEcology(); warmShaders(lake.detailFxGroup); },
          () => { lakeMaples.mountDetails(); warmShaders(lake.detailFxGroup); },
        ];
      },
    },
  });
  const deferred = [
    () => meadow("mid"),
    () => meadow("close-north"),
    () => northMaples.mountDetails(),
    () => { ecology = addEcology(scene, mobile, surfaces.pulse, onWildlifeFlight, loadModels); },
  ];
  function mountDeferredSlice() {
    deferredStartedAt ??= performance.now();
    deferred.shift()();
    if (!deferred.length) {
      stage2Ms = performance.now() - deferredStartedAt;
      warmShaders();
    }
  }
  function scheduleDeferred() {
    if (!disposed) deferredEnabled = true;
  }
  function ensureDeferredReady() {
    if (disposed) return;
    while (deferred.length) mountDeferredSlice();
    streamer.ensureAllReady();
  }
  function ensureDestination(x, z) {
    if (disposed || !Number.isFinite(x) || !Number.isFinite(z)) return;
    streamer.sample(x, z);
    for (const id of ["bridge-corridor", "bamboo-gorge", "moon-lake"]) {
      const level = streamer.target(id);
      if (level !== "LOD2") streamer.ensureZone(id, level);
    }
    ensureWalkReady(x, z);
  }
  function ensureWalkReady(x, z) {
    if (!bridgeReturn && z >= -10 && z < 25 && x > riverX(z) + riverHalfWidth(z)) streamer.ensureZone("bridge-corridor");
    if (streamer.level("bamboo-gorge") === "LOD2" && z >= 41.5 && z <= 87 && Math.hypot(x - 4, z - 48) < 28) {
      streamer.ensureZone("bamboo-gorge", "LOD1");
    }
    if (streamer.level("moon-lake") === "LOD2" && z >= 87.5 && Math.hypot(x - 8, z - 92) < 24) {
      streamer.ensureZone("moon-lake", "LOD1");
    }
  }
  const localWildlife = () => camera.position.z > southStart
    ? (streamer.isActiveForUpdate("moon-lake") ? southValley : null) : ecology;

  // GPU-driven sun motes (no per-frame CPU buffer upload)
  const motesN = mobile ? 65 : 120;
  const moteBase = new Float32Array(motesN * 3);
  const motePhase = new Float32Array(motesN);
  for (let i = 0; i < motesN; i++) {
    moteBase[i * 3] = -44 + rand() * 40;
    moteBase[i * 3 + 1] = ground(-35, 23) + rand() * 5;
    moteBase[i * 3 + 2] = 14 + rand() * 22;
    motePhase[i] = rand() * 6.283;
  }
  const moteGeo = new T.BufferGeometry();
  moteGeo.setAttribute("position", new T.BufferAttribute(moteBase, 3));
  moteGeo.setAttribute("aPhase", new T.BufferAttribute(motePhase, 1));
  const moteTime = { value: 0 };
  const motes = new T.Points(
    moteGeo,
    new T.ShaderMaterial({
      uniforms: {
        clock: moteTime,
        uStarStrength: atmosphere.uniforms.uStarStrength,
        uPixelRatio: { value: renderer.getPixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aPhase;
        uniform float clock;
        uniform float uPixelRatio;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += 0.6 * sin(clock * 0.15 + aPhase);
          p.y += 0.23 * sin(clock * 0.29 + aPhase);
          p.z += 0.3 * cos(clock * 0.19 + aPhase);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((24.0 * uPixelRatio) / max(1.0, -mv.z), 1.5, 5.5);
          vTwinkle = 0.6 + 0.4 * sin(clock * 0.9 + aPhase * 2.1);
        }`,
      fragmentShader: `
        uniform float uStarStrength;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = (1.0 - d * d) * 0.42 * vTwinkle * (1.0 - 0.72 * uStarStrength);
          gl_FragColor = vec4(0.97, 0.89, 0.72, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  const seasonFx = addSeasonParticles(scene, mobile);
  let season;
  function setSeason(value) {
    season = resolveSeason(value);
    const tint = { spring: 0xeef9df, summer: 0xffffff, autumn: 0xffcd83, winter: 0xd8eaf8 }[season];
    surfaces.groundMaterial.color.set(tint);
    vegetation.setSeason(season);
    seasonFx.set(season);
  }
  setSeason(options.save?.data.season);

  // GPU-driven twilight fireflies around mirror bay, reed banks, and forest margins
  const northFireflies = mobile ? 42 : 78;
  const fireflyCount = northFireflies + (mobile ? 8 : 15);
  const flyPos = new Float32Array(fireflyCount * 3);
  const flySeed = new Float32Array(fireflyCount * 2);
  const flyRand = rng(94127);
  for (let i = 0; i < fireflyCount; i++) {
    const zone = i % 3;
    let fx, fz;
    if (i >= northFireflies) {
      fz = moonLakeZ - 9 + flyRand() * 20;
      fx = riverX(fz) - riverHalfWidth(fz) + (flyRand() - .35) * 4.5;
    } else if (zone === 0) {
      fz = 7 + flyRand() * 22;
      fx = riverX(fz) + (flyRand() - 0.5) * (riverHalfWidth(fz) * 2.2 + 5);
    } else if (zone === 1) {
      fz = -31 + flyRand() * 17;
      fx = riverX(fz) + (flyRand() - 0.5) * (riverHalfWidth(fz) * 2.1 + 4);
    } else {
      fx = -38 + flyRand() * 28;
      fz = 12 + flyRand() * 20;
    }
    flyPos[i * 3] = fx;
    flyPos[i * 3 + 1] = Math.max(0.35, ground(fx, fz)) + 0.45 + flyRand() * 2.1;
    flyPos[i * 3 + 2] = fz;
    flySeed[i * 2] = flyRand() * 6.283;
    flySeed[i * 2 + 1] = 0.65 + flyRand() * 0.75;
  }
  const flyGeo = new T.BufferGeometry();
  flyGeo.setAttribute("position", new T.BufferAttribute(flyPos, 3));
  flyGeo.setAttribute("aFlySeed", new T.BufferAttribute(flySeed, 2));
  let musicTarget = 0;
  const musicAttraction = { value: 0 };
  const playerPosUniform = { value: new T.Vector3() };
  const fireflies = new T.Points(
    flyGeo,
    new T.ShaderMaterial({
      uniforms: {
        clock: moteTime,
        uFireflyStrength: atmosphere.uniforms.uFireflyStrength,
        uPlayerPos: playerPosUniform,
        uMusicAttraction: musicAttraction,
        uPixelRatio: { value: renderer.getPixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        attribute vec2 aFlySeed;
        uniform float clock;
        uniform vec3 uPlayerPos;
        uniform float uMusicAttraction;
        uniform float uPixelRatio;
        varying float vPulse;
        void main() {
          vec3 p = position;
          float ph = aFlySeed.x;
          float spd = aFlySeed.y;
          p.x += sin(clock * 0.55 * spd + ph) * 0.75;
          p.y += sin(clock * 0.85 * spd + ph * 1.7) * 0.34;
          p.z += cos(clock * 0.48 * spd + ph * 1.3) * 0.75;
          vec2 away = p.xz - uPlayerPos.xz;
          float dist = length(away);
          float react = 1.0 - smoothstep(0.6, 3.6, dist);
          p.y += react * 0.58;
          p.xz += (away / max(0.25, dist)) * react * 0.35;
          float lure = smoothstep(2.0, 4.2, dist) * (1.0 - smoothstep(5.0, 12.0, dist));
          p.xz -= away / max(0.25, dist) * lure * uMusicAttraction * 0.95;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float blink = smoothstep(0.15, 0.95, 0.5 + 0.5 * sin(clock * (1.8 * spd) + ph * 3.1));
          vPulse = 0.22 + 0.78 * blink;
          gl_PointSize = clamp((42.0 * uPixelRatio) / max(1.0, -mv.z) * (0.75 + 0.5 * vPulse), 2.5, 11.0);
        }`,
      fragmentShader: `
        uniform float uFireflyStrength;
        varying float vPulse;
        void main() {
          if (uFireflyStrength < 0.01) discard;
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 4.5);
          float alpha = core * vPulse * uFireflyStrength * 0.92;
          gl_FragColor = vec4(0.86, 1.0, 0.48, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  fireflies.frustumCulled = false;
  fireflies.renderOrder = 6;
  scene.add(fireflies);
  // Each petal starts in one of the two flowering crowns. One instanced draw
  // gives each a folded silhouette and keeps the drift continuous at any frame rate.
  const fullPetalCount = mobile ? 31 : 69;
  const petals = new T.InstancedMesh(
    new T.CircleGeometry(1, 6), new T.MeshLambertMaterial({side: T.DoubleSide}), fullPetalCount,
  );
  const petalRand = rng(49167), falling = [];
  const nearCrown = [13.7, 5.45, 12.7], farCrown = [23.8, 8.3, 23.2];
  for (let i = 0; i < petals.count; i++) {
    const [cx, cy, cz] = i % 3 === 0 ? nearCrown : farCrown;
    const angle = petalRand() * Math.PI * 2, radius = Math.sqrt(petalRand()) * 3.7;
    const x = cx + radius * Math.cos(angle), z = cz + radius * Math.sin(angle);
    const floor = Math.max(0.05, ground(x, z));
    falling.push({x, z, floor, height: Math.max(1, cy + petalRand() * 2 - floor),
      phase: petalRand(), period: 11 + petalRand() * 9, radius: 0.028 + petalRand() * 0.029});
    petals.setColorAt(i, color.set(i % 3 ? '#e2bbcc' : '#f7d8c8'));
  }
  petals.frustumCulled = false;
  petals.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(petals);
  let petalAccum = 0;
  mirror?.setSkipMeshes([...vegetation.getReflectionSkipMeshes(), petals, motes, fireflies, seasonFx.mesh]);
  warmShaders();
  const weather = new ValleyWeather();
  const thunderTint = new T.Color(0xb8cbff);
  const weatherFogTint = new T.Color();
  const weatherFx = addValleyWeatherFX(scene, {
    mobile,
    atmosphereUniforms: atmosphere.uniforms,
    tracked,
    calmMotion,
  });

  const noteGeometry = new T.BufferGeometry();
  const notePositions = new T.BufferAttribute(new Float32Array(32 * 3), 3).setUsage(T.DynamicDrawUsage);
  const noteColors = new T.BufferAttribute(new Float32Array(32 * 3), 3).setUsage(T.DynamicDrawUsage);
  const noteAlpha = new T.BufferAttribute(new Float32Array(32), 1).setUsage(T.DynamicDrawUsage);
  noteGeometry.setAttribute("position", notePositions);
  noteGeometry.setAttribute("tone", noteColors);
  noteGeometry.setAttribute("alpha", noteAlpha);
  const noteMaterial = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 tone;
      attribute float alpha;
      varying vec4 glow;
      void main() {
        glow = vec4(tone, alpha);
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(31.0 / max(0.2, -view.z), 3.0, 22.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec4 glow;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(glow.rgb, glow.a * pow(max(0.0, 1.0 - d), 2.0));
      }`
  });
  const noteCloud = new T.Points(noteGeometry, noteMaterial);
  noteCloud.frustumCulled = false;
  noteCloud.visible = false;
  let noteUntil = -Infinity;
  scene.add(noteCloud);
  const noteStart = new Float32Array(32).fill(-10);
  const noteOrigins = Array.from({ length: 32 }, () => new T.Vector3());
  const conchNoteOrigins = new Uint8Array(32);
  const noteColor = new T.Color();
  let nextNote = 0;
  function emitNote(midi, t, conch = null) {
    if (conch && calmMotion.matches) return;
    const i = nextNote++ % 32;
    conchNoteOrigins[i] = Number(!!conch && !conch.remote);
    if (conch) noteOrigins[i].set(conch.x, conch.y + .74, conch.z);
    else camera.getWorldDirection(noteOrigins[i]).multiplyScalar(2.2).add(camera.position);
    noteOrigins[i].x += (i % 5 - 2) * 0.09;
    noteStart[i] = t;
    noteUntil = t + 1.55;
    if (conch) noteColor.setHex(0xffd39b);
    else noteColor.setHSL(((midi % 24) / 24 + 0.08) % 1, 0.65, 0.72);
    noteColors.setXYZ(i, noteColor.r, noteColor.g, noteColor.b);
    noteColors.needsUpdate = true;
  }
  function clearConchEffects() {
    soundConches.clear();
    for (let index = 0; index < noteStart.length; index++) if (conchNoteOrigins[index]) noteStart[index] = -Infinity;
  }

  const hull = new T.BufferGeometry();
  hull.setAttribute("position", new T.Float32BufferAttribute([
    0, .15, .45, -.23, .14, .12, 0, 0, .13, .23, .14, .12,
    -.22, .14, -.22, 0, 0, -.23, .22, .14, -.22, 0, .19, -.45,
    0, .30, -.06
  ], 3));
  hull.setIndex([0,1,2, 0,2,3, 1,4,5, 1,5,2, 2,5,6, 2,6,3,
    4,7,5, 5,7,6, 1,8,4, 3,6,8, 0,8,1, 0,3,8, 4,8,7, 7,8,6]);
  hull.computeVertexNormals();
  const crease = new T.EdgesGeometry(hull, 18);
  const boats = Array.from({ length: 6 }, () => {
    const paper = new T.MeshLambertMaterial({ color: 0xfff5da, side: T.DoubleSide, transparent: true });
    const edge = new T.LineBasicMaterial({ color: 0xcaa979, transparent: true });
    const group = new T.Group();
    group.add(new T.Mesh(hull, paper), new T.LineSegments(crease, edge));
    group.visible = false;
    scene.add(group);
    return { group, paper, edge, born: -Infinity, z: 0, offset: 0 };
  });
  let nextBoat = 0;
  function launchBoat(x, z, t, petal = false) {
    const boat = boats[nextBoat++ % boats.length];
    const center = riverX(z);
    boat.z = z;
    boat.offset = Math.sign(x - center) * Math.max(0, riverHalfWidth(z) - 1.13);
    boat.born = t;
    boat.paper.color.setHex(petal ? 0xffb8c7 : 0xfff5da);
    boat.edge.color.setHex(petal ? 0xc9889e : 0xcaa979);
    surfaces.ripple(center + boat.offset, z, null, null, { skipStone: false });
  }
  function clearProgressEffects() {
    lanternBottle.clear();
    valleyRituals.clear();
    noteStart.fill(-10);
    noteUntil = -Infinity;
    noteCloud.visible = false;
    for (const boat of boats) {
      boat.born = -Infinity;
      boat.group.visible = false;
    }
  }
  function updateValleyEffects(t) {
    weatherFx.update(t, camera, weather.strikeCount);
    noteCloud.visible = t < noteUntil;
    if (noteCloud.visible) {
      for (let i = 0; i < noteStart.length; i++) {
        const age = t - noteStart[i];
        const visible = age < 1.55;
        noteAlpha.setX(i, visible ? Math.min(1, age * 12) * (1 - age / 1.55) : 0);
        if (!visible) continue;
        const origin = noteOrigins[i];
        notePositions.setXYZ(i, origin.x, origin.y + (calmMotion.matches ? 0 : age * .44), origin.z);
      }
      notePositions.needsUpdate = noteAlpha.needsUpdate = true;
    }
    for (const boat of boats) {
      if (boat.born === -Infinity) continue;
      const age = t - boat.born;
      const z = boat.z + 0.72 * age;
      const opacity = Math.min(1, age * 3, (26 - age) / 2, (30 - z) / 2);
      boat.group.visible = age < 26 && opacity > 0;
      if (!boat.group.visible) {
        if (age >= 26 || z >= 30) boat.born = -Infinity;
        continue;
      }
      const wave = calmMotion.matches ? 0 : Math.sin(t * 2.2 + boat.z);
      boat.group.position.set(riverX(z) + boat.offset * Math.exp(-age / 9), .075 + wave * .025, z);
      boat.group.rotation.set(wave * .07, Math.atan2(riverX(z + .5) - riverX(z - .5), 1), wave * .10);
      boat.paper.opacity = opacity;
      boat.edge.opacity = opacity * .73;
    }
  }
  let shadowFrames = 0;
  let petalsStaticUploaded = false;
  let lastShadowAt = -1;
  const lastSunDir = atmosphere.uniforms.uSunDirection.value.clone();
  const sunWorld = new T.Vector3();
  const sunNdc = new T.Vector3();
  const camFwd = new T.Vector3();

  let shadowMoveStep = 12;
  let frameAccum = 0;
  let frameCount = 0;
  let slowWindows = 0;
  let fastWindows = 0;

  function resizeResolution(dpr) {
    if (Math.abs(renderer.getPixelRatio() - dpr) < .001) return;
    renderer.setPixelRatio(dpr);
    grade.resize(holder.clientWidth || innerWidth, holder.clientHeight || innerHeight);
  }

  function applyQualityProfile(tier) {
    activeTier = tier;
    lightPool.setTier(tier);
    southValley?.setTier(tier);
    weatherFx.setQuality(tier);
    targetDpr = qualityDpr(tier, mobile, devicePixelRatio);
    if (tier === 0) {
      grade.setFastPath(mobile);
      grade.setQualityScale(1.0);
      grade.setBloomEnabled(!mobile);
      grade.setSharpen(0);
      atmosphere.uniforms.uShaderDetail.value = mobile ? 0.85 : 1.0;
      sun.castShadow = !deviceProfile.isSoftwareGL;
      shadowMoveStep = mobile ? 18 : 12;
      motes.visible = true;
      petals.count = mobile ? Math.max(12, Math.ceil(fullPetalCount * 0.65)) : fullPetalCount;
      mirror?.setEnabled(true);
      vegetation.setQuality("high");
      sunShafts.setEnabled(!mobile);
    } else if (tier === 1) {
      grade.setFastPath(mobile);
      grade.setBloomEnabled(!mobile);
      grade.setQualityScale(0.80);
      grade.setSharpen(0);
      atmosphere.uniforms.uShaderDetail.value = mobile ? 0.48 : 0.72;
      sun.castShadow = !deviceProfile.isSoftwareGL;
      shadowMoveStep = mobile ? 22 : 18;
      motes.visible = true;
      petals.count = Math.max(12, Math.ceil(fullPetalCount * (mobile ? 0.52 : 0.72)));
      mirror?.setEnabled(true);
      vegetation.setQuality("balanced");
      sunShafts.setEnabled(!mobile);
    } else {
      grade.setFastPath(true);
      grade.setQualityScale(mobile ? 0.75 : 0.65);
      grade.setBloomEnabled(false);
      grade.setSharpen(0);
      atmosphere.uniforms.uShaderDetail.value = 0.25;
      sun.castShadow = !deviceProfile.isLowEnd && !deviceProfile.isSoftwareGL;
      shadowMoveStep = 26;
      motes.visible = false;
      petals.count = Math.max(10, Math.ceil(fullPetalCount * 0.45));
      mirror?.setEnabled(false);
      vegetation.setQuality("performance");
      sunShafts.setEnabled(false);
    }
    resizeResolution(resolution.pixelRatio(targetDpr));
    vegetation.setMsaa(grade.getTargetStats().msaa >= 2);
    renderer.shadowMap.needsUpdate = sun.castShadow;
  }

  function setQuality(mode) {
    if (!["auto", "high", "balanced", "performance"].includes(mode)) return qualityMode;
    qualityMode = mode;
    resolution.reset();
    frameAccum = 0;
    frameCount = 0;
    slowWindows = 0;
    fastWindows = 0;
    if (mode === "high") applyQualityProfile(0);
    else if (mode === "balanced") applyQualityProfile(1);
    else if (mode === "performance") applyQualityProfile(2);
    else {
      autoTier = deviceProfile.initialTier;
      applyQualityProfile(autoTier);
    }
    return qualityMode;
  }

  applyQualityProfile(activeTier);

  let smoothSunMul = 1.0;
  let smoothHemiMul = 1.0;
  let smoothFogMul = 1.0;
  let smoothMistMul = 1.0;

  function syncAtmosphereToScene(t, dt) {
    atmosphere.update(dt, t);
    const L = atmosphere.lights;
    const profile = getWeatherProfile(weather.current);
    const flash = weather.update(t, calmMotion.matches, options.onThunder);
    atmosphere.syncWeather(profile, dt, flash, weather.lightningDir, dt === 0);
    const clear = atmosphere.uniforms.uWeatherClear.value;
    const stars = atmosphere.uniforms.uStarStrength.value;
    const relight = mobile ? (0.36 + 0.64 * clear) * (1 - 0.62 * stars) : 0;

    const kw = dt > 0 ? 1 - Math.exp(-1.9 * Math.min(dt, 0.1)) : 1;
    smoothSunMul += (profile.sunMul - smoothSunMul) * kw;
    smoothHemiMul += (profile.hemiMul - smoothHemiMul) * kw;
    smoothFogMul += (profile.fogDensityMul - smoothFogMul) * kw;
    smoothMistMul += (profile.mistMul - smoothMistMul) * kw;

    sun.color.copy(L.sunColor);
    sun.intensity = L.sunIntensity * smoothSunMul * (1 + relight * MOBILE_RELIGHTING.sunBoost) + flash * 1.15;
    if (flash > 0) sun.color.lerp(thunderTint, flash * 0.82);
    hemi.color.copy(L.hemiSky);
    hemi.groundColor.copy(L.hemiGround);
    hemi.intensity = L.hemiIntensity * smoothHemiMul * (1 - relight * MOBILE_RELIGHTING.hemiReduction) + flash * 0.42;
    skyBounce.color.copy(L.bounceColor);
    skyBounce.intensity = L.bounceIntensity * (0.65 + 0.35 * clear) * (1 - relight * MOBILE_RELIGHTING.bounceReduction);

    // Harmonize scene fog color & density with active weather and time-of-day (no feedback drift).
    scene.fog.color.copy(L.fogColor);
    if (profile.fogTint && profile.fogTintMix > 0) {
      weatherFogTint.set(profile.fogTint);
      const nightDim = 1.0 - stars * 0.58;
      weatherFogTint.multiplyScalar(nightDim);
      scene.fog.color.lerp(weatherFogTint, profile.fogTintMix * (0.4 + 0.6 * (1 - clear)));
    }
    if (flash > 0) scene.fog.color.lerp(thunderTint, flash * 0.22);
    atmosphere.uniforms.uFogColor.value.copy(scene.fog.color);
    scene.fog.density = L.fogDensity * smoothFogMul * (1 - relight * MOBILE_RELIGHTING.fogReduction);
    scene.background.copy(scene.fog.color);
    const sunClear = clear * (1 - stars * 0.85);
    const adaptedExposure = autoExposure.update(0.016, 1 - sunClear * 0.35, L.sunIntensity);
    renderer.toneMappingExposure = L.exposure * (adaptedExposure / 1.04) * (1.0 - atmosphere.uniforms.uCloudDarkness.value * 0.06);
    const envBase = ATMOSPHERE_PRESETS[atmosphere.getPresetId()]?.iblIntensity ?? (atmosphere.getPresetId() === "twilight" ? 0.78 : 0.85);
    const envStrength = envBase * (0.48 + 0.52 * clear) + flash * 0.35;
    valleyEnv.apply(scene, atmosphere.getPresetId(), envStrength);
    surfaces.setWaterEnvironment(scene.environment, envStrength);
    if (surfaces?.photoUniforms) surfaces.photoUniforms.uSunClear.value = sunClear;

    const curSunDir = atmosphere.uniforms.uSunDirection.value;

    const lampScale = atmosphere.uniforms.uLampScale.value;
    amberGlass.emissiveIntensity = 0.8 + 2.85 * lampScale;

    // Project sun direction to screen UV for crepuscular light scatter (dimmed when overcast/rainy)
    camera.updateMatrixWorld();
    sunWorld.copy(camera.position).addScaledVector(curSunDir, 220);
    sunNdc.copy(sunWorld).project(camera);
    camera.getWorldDirection(camFwd);
    const facingSun = clamp((camFwd.dot(curSunDir) + 0.15) / 1.15, 0, 1);
    const scatterGate = 0.12 + 0.88 * atmosphere.uniforms.uWeatherClear.value;
    const scatter = Math.pow(facingSun, 1.8) * atmosphere.uniforms.uSunScatterStrength.value * scatterGate;
    grade.setSunScreen(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5, scatter);
  }

  const shadowAmortizer = new StaticShadowAmortizer({
    sunAngleDeltaRad: 0.012,
    focusMoveThreshold: mobile ? 14.0 : 8.0,
    maxIdleFrames: mobile ? 45 : 20,
  });
  const drsGovernor = new GenshinDrsGovernor({ targetMs: 1000 / 58, minScale: 0.72, maxScale: 1.0 });
  let lastDrsScale = 1.0;
  const openWorldStreamer = new OpenWorldChunkStreamer({ nearRadius: 68, midRadius: 140, farRadius: 260, maxTransitionsPerFrame: 3 });
  const farGroves = [
    { id: "grove-nw", cx: -88, cz: -72, color: 0x3b5848 },
    { id: "grove-ne", cx: 88, cz: -64, color: 0x3f5e4c },
    { id: "grove-sw", cx: -86, cz: 78, color: 0x385446 },
    { id: "grove-se", cx: 84, cz: 86, color: 0x3d5b49 },
  ];
  const chunkNodeMap = new Map();
  for (const g of farGroves) {
    const impostor = createCrossCardTreeImpostor({ width: 5.5, height: 8.6, color: g.color });
    impostor.position.set(g.cx, landscapeHeight(g.cx, g.cz), g.cz);
    impostor.visible = false;
    markForWaterReflection(impostor, false);
    scene.add(impostor);
    freezeWorldTransform(impostor);
    tracked.add(impostor.geometry);
    tracked.add(impostor.material);
    chunkNodeMap.set(g.id, { userData: { impostorMesh: impostor }, visible: true, traverse() {} });
    openWorldStreamer.registerChunk(g.id, g.cx, g.cz);
  }

  const maskedValleyRoots = [];
  const shadowFrameState = { sunAngleRad: 0, focusX: 0, focusZ: 0 };
  function followShadow() {
    if (!sun.castShadow) return;
    const sunDir = atmosphere.uniforms.uSunDirection.value;
    shadowFrameState.sunAngleRad = Math.atan2(sunDir.y, sunDir.x);
    shadowFrameState.focusX = camera.position.x;
    shadowFrameState.focusZ = camera.position.z;
    const shouldBake = shadowAmortizer.applyToRenderer(renderer, shadowFrameState);
    if (shouldBake) tightShadow.update(camera.position, sunDir, renderer);
  }

  function render(t, dt, speed = 0, frameMs = dt * 1000) {
    const profile = performanceCapture.beginFrame(frameMs, !mainWorldGroup.visible);
    try {
      return renderFrame(t, dt, speed, frameMs, profile ?? undefined);
    } finally {
      profile?.endFrame();
      if (!firstWorldRendered) {
        firstWorldRendered = true;
        if (shadowDepthWarmup.enabled && shaderWarmQueue.size) warmShaders(shaderWarmQueue.values().next().value);
      }
    }
  }

  function renderFrame(t, dt, speed, frameMs, profile) {
    socialWorld?.update(t, dt, speed, captureInProgress);
    if (resolution.update(frameMs, qualityMode === "auto", targetDpr)) resizeResolution(resolution.pixelRatio(targetDpr));
    if (qualityMode === "auto" && frameMs > 0 && frameMs < 200) {
      const scale = drsGovernor.sample(frameMs);
      if (scale !== lastDrsScale) {
        grade.setQualityScale(scale);
        lastDrsScale = scale;
      }
    }
    const streamChanges = openWorldStreamer.update(camera.position.x, camera.position.z);
    for (const ch of streamChanges) {
      const node = chunkNodeMap.get(ch.id);
      if (node) applyChunkTierToSceneNode(node, ch.nextTier);
    }
    if (deferredEnabled && dt > 0) {
      const loaded = streamer.update(camera.position.x, camera.position.z);
      if (!loaded && deferred.length) mountDeferredSlice();
    }
    if (qualityMode === "auto" && dt > 0.001 && dt < 0.12) {
      frameAccum += dt;
      frameCount++;
      if (frameAccum >= 1.5) {
        const avgFps = frameCount / frameAccum;
        frameAccum = 0;
        frameCount = 0;
        if (avgFps < 18 && autoTier < 2) {
          // Severe lag: drop immediately in one window instead of stalling.
          autoTier++;
          applyQualityProfile(autoTier);
          slowWindows = 0;
          fastWindows = 0;
        } else if (avgFps < 28) {
          slowWindows++;
          fastWindows = 0;
          if (slowWindows >= 2 && autoTier < 2) {
            autoTier++;
            applyQualityProfile(autoTier);
            slowWindows = 0;
          }
        } else if (avgFps > 52) {
          fastWindows++;
          slowWindows = 0;
          if (fastWindows >= 3 && autoTier > deviceProfile.initialTier) {
            autoTier--;
            applyQualityProfile(autoTier);
            fastWindows = 0;
          }
        } else {
          slowWindows = 0;
          fastWindows = 0;
        }
      }
    }

    syncAtmosphereToScene(t, dt);
    if (streamer.level("moon-lake") !== "LOD2") {
      southValley?.update(t, camera, weather.current, speed, streamer.isActiveForUpdate("moon-lake"));
    }
    const skyId = atmosphere.getPresetId();
    soundConches.update(t);
    updateMeteors(t, skyId);
    fireflies.visible = atmosphere.uniforms.uFireflyStrength.value >= 0.01;
    seasonFx.update(camera, t, skyId === "twilight" || skyId === "dusk", weather.current === "wind");
    fishing.update(t);
    sky.position.copy(camera.position);
    playerPosUniform.value.copy(camera.position);
    moteTime.value = calmMotion.matches ? 0 : t;
    vegetation.update(t, camera.position, speed, weather.current === "wind" ? 2.3 : 1);
    surfaces.update(t, dt);
    sunlitDust.update(
      calmMotion.matches ? 0 : t,
      camera.position,
      atmosphere.lights.sunColor.getHex(),
      atmosphere.uniforms.uWeatherClear.value * (1 - atmosphere.uniforms.uStarStrength.value),
    );
    musicAttraction.value += (musicTarget - musicAttraction.value) * (1 - Math.exp(-dt * 1.6));
    if (camera.position.z <= southStart) ecology?.update(t, camera, speed, musicAttraction.value);
    if (streamer.isActiveForUpdate("bamboo-gorge")) updateWetland?.(t);
    moments.update(t, dt);
    updateRavine(t);
    updateMist(t, smoothMistMul * (activeTier === 2 ? 0.65 : 1));
    lanternBottle.update(t, reducedMotion.matches);
    valleyRituals.update(t);
    if (dt === 0) {
      const wind = weather.current === "wind" ? 2.3 : .85;
      updateZoneLife(t, 0, wind, skyId, camera.position.x, camera.position.z);
    }
    updateRealms(t);
    updateValleyEffects(t);
    sunShafts.update(t);

    const petalTime = calmMotion.matches ? 0 : t;
    petalAccum += dt;
    if ((!calmMotion.matches && (dt === 0 || petalAccum >= 1 / 30)) || !petalsStaticUploaded) {
      if (petalAccum >= 1 / 30) petalAccum = 0;
      falling.forEach((leaf, i) => {
        const fall = (leaf.phase + petalTime / leaf.period) % 1;
        const turn = fall * 10 + leaf.phase * 24;
        const size = leaf.radius * Math.min(1, fall * 15, (1 - fall) * 15);
        dummy.position.set(leaf.x - fall * 1.5 + Math.sin(turn) * 0.53,
          leaf.floor + leaf.height * (1 - fall), leaf.z + Math.cos(turn * 0.74) * 0.56);
        dummy.rotation.set(turn * 0.9, turn * 1.3, turn);
        dummy.scale.set(size * 0.68, size, size);
        dummy.updateMatrix();
        petals.setMatrixAt(i, dummy.matrix);
      });
      petals.instanceMatrix.needsUpdate = true;
      petalsStaticUploaded = true;
    }
    if (shadowFrames++ < 3) renderer.shadowMap.needsUpdate = true;
    followShadow();
    cardInspector.update(dt, reducedMotion.matches);
    forageCamp.setLiftedCard(cardInspector.cardId());
    lightPool.update(camera.position, dt);
    held.update(t, dt, reducedMotion.matches);

    // All scene animation, including the camera-mounted foreground, is now settled.
    // Share this frame's world matrices across reflection, main and foreground views.
    const autoUpdate = scene.matrixWorldAutoUpdate;
    if (autoUpdate) scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    try {
      renderViews(profile);
    } finally {
      scene.matrixWorldAutoUpdate = autoUpdate;
    }
  }

  function renderViews(profile) {
    if (mainWorldGroup.visible) {
      if (mobile) vegetation.updateView(camera);
      for (const compactor of frustumCompactors) compactor.update(camera);
      mirror?.update(scene, camera, water, profile);
      grade.render(profile, captureInProgress);
    } else {
      // Preserve parentage for streamed nodes while masking the valley render.
      const first = maskedValleyRoots.length;
      for (const root of scene.children) {
        if (root.visible && root !== camera && root !== secretRealm.group && !root.isLight && !root.userData.realmTraveler) {
          maskedValleyRoots.push(root);
          root.visible = false;
        }
      }
      try {
        renderRealmAvatarReflection(profile);
        grade.render(profile, captureInProgress);
      }
      finally {
        for (let i = first; i < maskedValleyRoots.length; i++) maskedValleyRoots[i].visible = true;
        maskedValleyRoots.length = first;
      }
    }
    if (held.visible() || cardInspector.visible() || socialWorld?.foreground()) {
      const autoClear = renderer.autoClear, background = scene.background, autoReset = renderer.info.autoReset;
      renderer.autoClear = false;
      renderer.info.autoReset = false;
      scene.background = null;
      camera.layers.set(6);
      profile?.beginPass("foreground");
      try {
        renderer.clearDepth();
        renderer.render(scene, camera);
      } finally {
        profile?.endPass();
        camera.layers.set(0);
        scene.background = background;
        renderer.info.autoReset = autoReset;
        renderer.autoClear = autoClear;
      }
    }
  }
  function resize() {
    const w = holder.clientWidth || innerWidth,
      h = holder.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    mirror?.resize(w, h);
    avatarMirror?.resize(w, h);
    grade.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  let released;
  function dispose() {
    if (released) return released;
    disposed = true;
    socialWorld?.dispose();
    deferred.length = 0;
    for (const cancel of cancelModelSubscriptions) cancel();
    updateRavine.cancel?.();
    cardInspector.hide();
    collectResources();
    held.hide();
    tracked.forEach((o) => o.dispose());
    mirror?.dispose();
    avatarMirror?.dispose();
    grade.dispose();
    lightPool.dispose();
    valleyEnv.dispose();
    proceduralEnv.dispose();
    sun.shadow.dispose();
    shadowDepthWarmup.dispose();
    performanceCapture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    scene.clear();
    return released = { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
  }
  function updateZoneLife(t, dt, wind, sky, x, z) {
    forageCamp.syncPickups(t, sky);
    if (streamer.isActiveForUpdate("north-camp")) {
      forageCamp.update(t, dt, sky, wind);
      garden.update(t, dt, sky, wind, x, z);
      if (northLeaves.visible) northMaples.update(dt, wind, sky);
    }
    if (streamer.isActiveForUpdate("bridge-corridor")) {
      bridgeMaples.update(dt, wind, sky);
      bridgeReturn?.update(t, dt, wind, sky);
    }
    if (streamer.isActiveForUpdate("bamboo-gorge")) {
      gardenCorridor?.update(t, dt, wind, sky);
      gardenReturn?.update(t, dt, wind, sky);
    }
    if (streamer.isActiveForUpdate("moon-lake")) lakeMaples?.update(dt, wind, sky);
  }
  collectResources();
  const raycastCamera = createSceneCameraRaycast(scene, () => [
    camera,
    socialWorld?.avatar?.root,
  ]);
  resize();
  return {
    raycastCamera,
    get secretRealm() { return secretRealm; },
    loadSecretRealm,
    async mountMultiplayer(game) {
      const { mountValleySocial } = await import("./social-chat.js");
      if (disposed) return null;
      return socialWorld = mountValleySocial(game, { scene, mirror, lightPool });
    },
    scheduleDeferred,
    ensureDeferredReady,
    ensureDestination,
    ensureWalkReady,
    ensureZone: (id, lod) => streamer.ensureZone(id, lod),
    setMoonLakePrototype(enabled) {
      moonLakePrototype = Boolean(enabled);
      mirror?.setCropEnabled(moonLakePrototype);
      for (const apply of reflectionTerrainVariants) apply(moonLakePrototype);
      const combinedDraws = southValley?.setStaticBatchEnabled(moonLakePrototype) ?? 0;
      renderer.shadowMap.needsUpdate = true;
      return { enabled: moonLakePrototype, combinedDraws };
    },
    getMoonLakeReflectionCoverage: () => mirror?.getCoverage() ?? null,
    shadowDepthWarmup,
    setMainSceneStaticBatch(enabled, { garden: includeGarden = true, bridge = true } = {}) {
      const gardenDraws = garden.setStaticBatchEnabled(Boolean(enabled && includeGarden));
      const bridgeDraws = gardenBridge.setPostBatchEnabled(Boolean(enabled && bridge));
      renderer.shadowMap.needsUpdate = true;
      return { enabled: Boolean(enabled), gardenDraws, bridgeDraws };
    },
    isColliderActive: collider => colliderGroups.get(collider)?.visible !== false,
    getStage2Ms: () => stage2Ms,
    setMusicAttraction: active => { musicTarget = Number(active); },
    residentPositions: residentLife.states,
    residentList: residentLife.list,
    residentBeacons: residentLife.beacons,
    updateValleyLife(t, dt, game, travelSpeed) {
      const sky = atmosphere.getPresetId(), wind = weather.current === "wind" ? 2.3 : .85;
      residentLife.update(t, dt, game, sky, weather.current);
      dandelions.update(t, game.x, game.z, travelSpeed, wind);
      surfaces.updateClimate(dt, weather.current, season, sky);
      updateZoneLife(t, dt, wind, sky, game.x, game.z);
    },
    lanternBottle,
    forageCamp,
    garden,
    canopyCover: vegetation.canopyCover,
    cardInspector,
    soundConches,
    triggerMeteor,
    clearConchEffects,
    setFishing: fishing.set,
    setWeather: (id, t) => weather.set(id, t),
    triggerThunder: (t, azimuth) => weather.triggerThunder(t, azimuth),
    emitNote,
    setHeldInstrument(active, type, dock) {
      if (active) cardInspector.hide();
      held.set(active, type, dock);
    },
    hideHeldInstrument: held.hide,
    triggerInstrumentKey: held.trigger,
    spawnNoteParticle: emitNote,
    setSeason,
    launchBoat,
    launchSkyLantern: valleyRituals.launch,
    flashMushroom: valleyRituals.flash,
    playRemoteCatch(x, z, time) {
      surfaces.pulse(x, z, .45);
      socialWorld?.remoteCatch(x, waterLevel, z, time);
    },
    playRemoteBamboo: time => garden.pour(time),
    rippleVisual: surfaces.ripple,
    clearProgressEffects,
    renderer,
    performanceCapture,
    camera,
    render,
    resize,
    dispose,
    colliders,
    ripple(x, z, fromX = null, fromZ = null, options) {
      surfaces.ripple(x, z, fromX, fromZ, options);
      ecology?.disturb(x, z);
    },
    pulse: surfaces.pulse,
    observe: (...args) => localWildlife()?.observe(...args) ?? null,
    getObservationState: () => localWildlife()?.getObservationState() ?? { id: null, progress: 0 },
    clearObservation: () => { ecology?.clearObservation(); southValley?.clearObservation(); },
    moment: moments.trigger,
    setAtmosphere(id, instant = false) {
      const state = atmosphere.setPreset(id, instant);
      if (instant) {
        lastSunDir.copy(atmosphere.uniforms.uSunDirection.value);
        renderer.shadowMap.needsUpdate = true;
      }
      return state;
    },
    cycleAtmosphere: () => atmosphere.cycle(),
    getAtmosphere: () => atmosphere.getState(),
    setAutoCycle: (enabled) => atmosphere.setAutoCycle(enabled),
    setCinemaPreset: (id, opts) => grade.setCinemaPreset(id, opts),
    getCinemaPreset: () => grade.getCinemaPreset(),
    setQuality,
    getQuality: () => ({
      mode: qualityMode,
      activeTier,
      gradeScale: grade.getQualityScale(),
    }),
    getStats: () => ({
      deferredReady: stage2Ms !== null,
      deferredPending: deferred.length,
      calls: renderer.info.render.calls,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      activePointLights: lightPool.stats().poolSize,
      virtualLights: lightPool.stats().registered,
      currentDpr: renderer.getPixelRatio(),
      zoneStates: streamer.states(),
      frameMsEma: resolution.frameMsEma,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      quality: qualityMode,
      region: camera.position.z > southStart ? "south" : "north",
      autoTier,
      activeTier,
      deviceProfile,
      shaderDetail: atmosphere.uniforms.uShaderDetail.value,
      castShadow: sun.castShadow,
      atmosphere: atmosphere.getState().id,
      cinemaPreset: grade.getCinemaPreset(),
      weather: weather.current,
      season,
      pixelRatio: renderer.getPixelRatio(),
      heldInstrument: held.stats(),
      surfaceState: surfaces.surfaceState(),
      residentRoutines: residentLife.stats(),
      campfire: forageCamp.stats(),
      warmTeapot: forageCamp.teapotVisible(),
      easelCard: forageCamp.easelStats(),
      garden: garden.stats(),
      conchGlow: soundConches.visible(),
      meteors: meteors.filter(meteor => meteor.root.visible).length,
      dandelions: dandelions.stats(),
      ...grade.getTargetStats(),
      ...valleyRituals.stats(),
    }),
    captureFrame(t = 0, withThumbnail = false) {
      captureInProgress = true;
      try { render(t, 0, 0); } finally { captureInProgress = false; }
      const canvas = renderer.domElement;
      return {
        image: canvas.toDataURL("image/png"),
        thumbnail: withThumbnail ? makeThumbnail(canvas) : undefined,
        albumThumbnail: makeThumbnail(canvas, 28 / 25),
      };
    },
  };
}
