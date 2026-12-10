import { Vector3 } from "three";
import { freezeLocalTransform } from "./static-meshes.js";
import { applyGenshinFoliageTranslucency } from "./genshin-visual-enhancers.js";
import { createMeadowDistanceCompactor } from "./meadow-distance-compactor.js";
import { InstancedFrustumCompactor } from "./perf-level3-instancing.js";
import { applyGenshinGpuFoliage } from "./genshin-gpu-foliage.js";
import { markForWaterReflection } from "./genshin-water-reflection.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bridgeDeck, clamp, onFishingDeck, paths, southStart, tarotStandClearance, trailMoments } from "./terrain.js";
import { gardenClearance, gardenSightClearance } from "./garden-artistry.js";
import { corridorArtClearance } from "./garden-corridor.js";
import { campPoints, warmTeapotPoint } from "./forage-camp.js";
import { flowerPatches } from "./ground-habitats.js";
import grassMaskURL from "./meadow-masks.webp";

const turn = Math.PI * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

export function applySphericalCrownNormals(geometry, crownCenter, upBias = 0.25) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const radial = new Vector3(), up = new Vector3(0, 1, 0);
  for (let i = 0; i < position.count; i++) {
    radial.fromBufferAttribute(position, i).sub(crownCenter).normalize();
    radial.lerp(up, upBias).normalize();
    normal.setXYZ(i, radial.x, radial.y, radial.z);
  }
  normal.needsUpdate = true;
  return geometry;
}

// The same alpha atlas gives needles, leaves, and the understory their fine edges.
// Per-tree silhouettes, color, and growth direction are generated in world space.
export function addVegetation(
  T,
  scene,
  {
    ground, nearPath, waterDistance, spawn, seat, riverX, rng, chime, landBounds,
    riverHalfWidth = () => 3.3,
    bankDistance = (x, z) => waterDistance(x, z) - riverHalfWidth(z),
  },
  { atlas, barkMaterial, tracked, colliders, mobile = false, useMsaa = !mobile, atmosphereUniforms = null, frost, realmClearance },
) {
  const layout = rng(734214);
  const time = { value: 0 };
  const windStrength = { value: 1 };
  const footfall = { value: new T.Vector3() };
  let previousTime = 0;
  let lastCullX, lastCullZ, lastCullQuality;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const dummy = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  const start = new T.Vector3();
  const direction = new T.Vector3();
  const batches = new Map(), detailMeshes = [], closeMeadowMeshes = [], midMeadowMeshes = [], farMeadowMeshes = [];
  const meadowCompactors = new WeakMap();
  const viewCompactors = [];
  let qualityMul = 1.0;
  const detailDistance = mobile ? 28 : 38;
  const closeMeadowDistance = mobile ? 17 : 20;
  const midMeadowDistance = mobile ? 23 : 44;
  const farMeadowDistance = 96;

  const meadowFadeDistance = { close: closeMeadowDistance, mid: midMeadowDistance, far: farMeadowDistance };

  function batch(name, geometry, material, { shadow = false, depth = null, tile = 0, nearby = false, meadow = "", viewBound = 0 } = {}) {
    batches.set(name, { geometry, material, shadow, depth, tile, nearby, meadow, viewBound, entries: [] });
  }

  function put(name, x, y, z, sx, sy, sz, yaw, tint, pitch = 0, roll = 0) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(pitch, yaw, roll, "YXZ");
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    batches.get(name).entries.push([dummy.matrix.clone(), new T.Color(tint)]);
  }

  function limb(ax, ay, az, bx, by, bz, radius, tint, distant = false) {
    start.set(ax, ay, az);
    direction.set(bx, by, bz).sub(start);
    dummy.position.copy(start).addScaledVector(direction, 0.5);
    const length = direction.length();
    dummy.quaternion.setFromUnitVectors(up, direction.normalize());
    dummy.scale.set(radius, length, radius);
    dummy.updateMatrix();
    batches.get(distant ? "distantWood" : "wood").entries.push([
      dummy.matrix.clone(), new T.Color(tint),
    ]);
  }

  function atlasCard(column, row, shape) {
    const geometry = new T.PlaneGeometry(1, 1, mobile ? 2 : 3, 2);
    const positions = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      const length = Math.sin(Math.PI * u);
      if (shape === "spray") {
        // Fold each pine spray around its axis so neighboring cards overlap
        // instead of reading as flat, identical radial branches.
        positions.setXYZ(i, u, (v - 0.19) * 0.89 - u * 0.14, length * (v - 0.32) * 0.27);
      } else if (shape === "crown") {
        positions.setXYZ(i, u - 0.52, v - 0.43 - u * u * 0.09,
          length * Math.sin(Math.PI * v) * 0.31 + (u - 0.5) * (v - 0.5) * 0.46);
      } else {
        positions.setXYZ(i, (u - 0.5) * (0.70 + 0.30 * v), v - v * v * 0.12,
          Math.sin(turn * u) * v * 0.18 + v * v * 0.36);
      }
      uv.setXY(i, column * 0.5 + 0.009 + u * 0.482, (1 - row) * 0.5 + 0.009 + v * 0.482);
    }
    positions.needsUpdate = true;
    uv.needsUpdate = true;
    if (shape === "ground") geometry.computeVertexNormals();
    else applySphericalCrownNormals(geometry, new T.Vector3(shape === "spray" ? -.15 : 0, -.13, -.18));
    return geometry;
  }

  function flutter(material, strength, tone = false, nearby = false, bends = false, crown = false) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.forestTime = time;
      shader.uniforms.windStrength = windStrength;
      shader.vertexShader = "uniform float windStrength;\nuniform float forestTime;\n" + shader.vertexShader;
      if (tone) {
        shader.uniforms.uSunDirection = atmosphereUniforms?.uSunDirection ?? { value: new T.Vector3(0.87, 0.19, 0.43) };
        shader.uniforms.uSunTint = atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) };
        shader.uniforms.uStarStrength = atmosphereUniforms?.uStarStrength ?? { value: 0.0 };
        shader.uniforms.uWeatherClear = atmosphereUniforms?.uWeatherClear ?? { value: 1.0 };
        shader.uniforms.uRainStrength = atmosphereUniforms?.uRainStrength ?? { value: 0.0 };
        shader.vertexShader = "varying vec3 vLeafWorld;\nvarying float vLeafElev;\nvarying vec3 vLeafLocal;\n" + shader.vertexShader;
      }
      if (bends) {
        shader.uniforms.vegetationFootfall = footfall;
      shader.uniforms.valleyFrost = frost;
        shader.vertexShader = "uniform vec3 vegetationFootfall;\n" + shader.vertexShader;
      }
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n"
        + "vec2 treeOrigin = vec2(0.0);\n"
        + "#ifdef USE_INSTANCING\n treeOrigin = instanceMatrix[3].xz;\n#endif\n"
        + "float gust = sin(forestTime * 1.08 + treeOrigin.x * .15 + treeOrigin.y * .10) * .76"
        + " + sin(forestTime * 1.81 - treeOrigin.y * .31) * .24;\n"
        + "float leafShimmer = sin(forestTime * 3.65 + position.x * 6.5 + position.y * 4.8 + treeOrigin.x * 0.7) * 0.16;\n"
        + "float height = max(0.0, position.y);\n"
        + "transformed.x += (gust + leafShimmer) * " + strength.toFixed(4) + " * windStrength * height * height;\n"
        + "transformed.z += (cos(forestTime * .87 + treeOrigin.x * .12) + leafShimmer * 0.6) * "
        + (strength * 0.42).toFixed(4) + " * windStrength * height;\n"
        + (bends ? `
          #ifdef USE_INSTANCING
          vec2 away = treeOrigin - vegetationFootfall.xy;
          float footDistance = length(away);
          float pressure = (1.0 - smoothstep(.18, 1.35, footDistance)) * vegetationFootfall.z;
          vec3 lean = vec3(away.x, 0.0, away.y) * (pressure / max(.18, footDistance));
          vec3 right = instanceMatrix[0].xyz;
          vec3 forward = instanceMatrix[2].xyz;
          transformed.x += dot(lean, right) / dot(right, right) * height * height * .77;
          transformed.z += dot(lean, forward) / dot(forward, forward) * height * height * .77;
          #endif
          ` : "")
        + (nearby ? `float detail = distance(cameraPosition.xz, treeOrigin);
          transformed *= 1.0 - smoothstep(${detailDistance - 9}.0, ${detailDistance}.0, detail);` : "")
        + (tone ? `
          vec4 lw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lw = instanceMatrix * lw;
          #endif
          vLeafWorld = (modelMatrix * lw).xyz;
          vLeafLocal = position;
          vLeafElev = clamp(position.y + 0.35, 0.0, 1.0);` : ""),
      );
      if (tone) {
        shader.fragmentShader =
          "uniform vec3 uSunDirection;\nuniform vec3 uSunTint;\nuniform float uStarStrength;\nuniform float uWeatherClear;\nuniform float uRainStrength;\nvarying vec3 vLeafWorld;\nvarying float vLeafElev;\nvarying vec3 vLeafLocal;\n" +
          shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>",
          "#include <map_fragment>\n"
          + "float brushValue = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));\n"
          + "float leafTone = mix(.36, 1.38, smoothstep(.018, .38, brushValue));\n"
          + "vec3 leafPigment = mix(vec3(leafTone), .24 + diffuseColor.rgb * 2.1, .34);\n"
          + "vec3 canopyShade = mix(vec3(.80,.93,.99), vec3(1.11,1.03,.82), smoothstep(.04,.38,brushValue));\n"
          + "float dapple = 0.93 + 0.07 * sin(vLeafWorld.x * 0.55 + vLeafWorld.z * 0.42);\n"
          + "float crownGrad = mix(0.79, 1.15, vLeafElev) * dapple;\n"
          + (crown ? "float crownAo = mix(.68, 1.0, smoothstep(.04, .54, length(vec3(vLeafLocal.x, (vLeafLocal.y + .10) * .85, vLeafLocal.z))));\n" : "float crownAo = 1.0;\n")
          + "vec3 viewRay = normalize(vLeafWorld - cameraPosition);\n"
          + "float sss = pow(max(0.0, dot(viewRay, normalize(uSunDirection))), 3.0) * (0.45 + 0.55 * vLeafElev) * (0.18 + 0.82 * uWeatherClear);\n"
          + "vec3 wetFoliage = mix(vec3(1.0), vec3(0.76, 0.86, 0.90), uRainStrength * 0.58);\n"
          + "diffuseColor.rgb = (leafPigment * canopyShade * crownGrad * crownAo * wetFoliage) + uSunTint * vec3(0.24, 0.32, 0.12) * sss * (1.0 - 0.65 * uStarStrength);",
        );
      }
    };
    material.customProgramCacheKey = () => "valley-foliage-v2-" + strength + "-" + tone + "-" + nearby + "-" + bends + "-" + crown;
    return material;
  }

  const foliageMaterials = [];
  function foliage(strength, emissive, intensity, map = atlas, crown = true) {
    const material = flutter(new T.MeshLambertMaterial({
      map,
      alphaToCoverage: useMsaa,
      alphaTest: useMsaa ? 0.35 : 0.43,
      side: T.DoubleSide,
      emissive,
      emissiveIntensity: intensity,
    }), strength, true, false, false, crown);
    foliageMaterials.push(material);
    return material;
  }

  const trunks = flutedLimbGeometry(T, mobile);
  const distantTrunks = new T.CylinderGeometry(0.68, 1, 1, 8);
  const pine = atlasCard(0, 0, "spray");
  const broadleaf = atlasCard(1, 0, "crown");
  const needles = foliage(0.037, 0x344e32, 0.13);
  const hardwood = foliage(0.04, 0x584d2b, 0.16);
  const woodland = foliage(0.16, 0x3e412d, 0.12, atlas, false);
  const foliageDepth = (strength) => flutter(new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking, map: atlas, alphaTest: 0.43, side: T.DoubleSide,
  }), strength);
  const pineDepth = foliageDepth(0.037), leafDepth = foliageDepth(0.04);
  tracked.add(pineDepth);
  tracked.add(leafDepth);
  const groundTiles = { tile: 0 }, nearbyTiles = { tile: 72, nearby: true };
  const closeMeadowTiles = { tile: 24, meadow: "close" };
  const midMeadowTiles = { tile: mobile ? 36 : 48, meadow: "mid" };
  const farMeadowTiles = { tile: 48, meadow: "far" };
  const treeTile = mobile ? 72 : 0;
  batch("wood", trunks, barkMaterial, { shadow: true, tile: treeTile });
  batch("distantWood", distantTrunks, barkMaterial, { viewBound: mobile ? 14 : 0 });
  batch("shrubWood", shrubWoodGeometry(T, rng(41982)), barkMaterial, groundTiles);
  batch("pine", pine, needles, { shadow: true, depth: pineDepth, tile: treeTile });
  const groveAtlas = pineCrownAtlas(T, rng(3981));
  const groveMaterial = foliage(0.018, 0x273c32, 0.10, groveAtlas);
  tracked.add(groveAtlas);
  for (let variant = 0; variant < 3; variant++) {
    const crown = applySphericalCrownNormals(new T.PlaneGeometry(1, 1, 3, 2), new T.Vector3(0, -.18, -.23));
    const uv = crown.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, (variant + 0.012 + uv.getX(i) * 0.976) / 3);
    }
    batch("pineCanopy" + variant, crown, groveMaterial, { viewBound: mobile ? 10 : 0 });
  }
  batch("broadleaf", broadleaf, hardwood, { shadow: true, depth: leafDepth, tile: treeTile });
  batch("distantBroadleaf", broadleaf, hardwood, { viewBound: mobile ? 14 : 0 });
  function meadowFlutter(material, strength, maxDist, fadeSpan) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.forestTime = time;
      shader.uniforms.windStrength = windStrength;
      shader.uniforms.vegetationFootfall = footfall;
      shader.uniforms.valleyFrost = frost;
      shader.uniforms.uSunDirection = atmosphereUniforms?.uSunDirection ?? { value: new T.Vector3(0.87, 0.19, 0.43) };
      shader.uniforms.uSunTint = atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) };
      shader.uniforms.uStarStrength = atmosphereUniforms?.uStarStrength ?? { value: 0.0 };
      shader.uniforms.uWeatherClear = atmosphereUniforms?.uWeatherClear ?? { value: 1.0 };
      shader.uniforms.uRainStrength = atmosphereUniforms?.uRainStrength ?? { value: 0.0 };
      shader.vertexShader = "uniform float windStrength;\nuniform float forestTime;\nuniform vec3 vegetationFootfall;\nvarying float vWindWave;\nvarying float vBladeT;\nvarying vec3 vMeadowWorld;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        const bool skipInactiveMeadowEffects = ${mobile};
        vec2 mOrigin = vec2(0.0);
        #ifdef USE_INSTANCING
          mOrigin = instanceMatrix[3].xz;
        #endif
        float wave = sin(forestTime * 1.65 + mOrigin.x * 0.21 + mOrigin.y * 0.15) * 0.72
          + sin(forestTime * 2.55 - mOrigin.x * 0.14 + mOrigin.y * 0.29) * 0.28;
        vWindWave = wave;
        float h = max(0.0, position.y);
        vBladeT = clamp(h / 0.52, 0.0, 1.0);
        float bend = h * h;
        transformed.x += (wave * 0.68 + 0.16) * ${strength.toFixed(4)} * windStrength * bend;
        transformed.z += cos(forestTime * 1.28 + mOrigin.y * 0.20 - mOrigin.x * 0.12) * ${(strength * 0.52).toFixed(4)} * windStrength * bend;
        #ifdef USE_INSTANCING
          if (!skipInactiveMeadowEffects || vegetationFootfall.z > 0.0) {
            vec2 away = mOrigin - vegetationFootfall.xy;
            float footDistance = length(away);
            // The falloff reaches zero at 1.55 m.
            if (!skipInactiveMeadowEffects || footDistance < 1.55) {
              float pressure = (1.0 - smoothstep(.20, 1.55, footDistance)) * vegetationFootfall.z;
              vec3 lean = vec3(away.x, 0.0, away.y) * (pressure / max(.20, footDistance));
              vec3 right = instanceMatrix[0].xyz;
              vec3 forward = instanceMatrix[2].xyz;
              transformed.x += dot(lean, right) / max(0.001, dot(right, right)) * bend * 0.92;
              transformed.z += dot(lean, forward) / max(0.001, dot(forward, forward)) * bend * 0.92;
            }
          }
        #endif
        float mDist = distance(cameraPosition.xz, mOrigin);
        transformed *= 1.0 - smoothstep(${(maxDist - fadeSpan).toFixed(1)}, ${maxDist.toFixed(1)}, mDist);
        vec4 mwPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mwPos = instanceMatrix * mwPos;
        #endif
        vMeadowWorld = (modelMatrix * mwPos).xyz;
      `);
      shader.fragmentShader = "uniform float valleyFrost;\nuniform vec3 uSunDirection;\nuniform vec3 uSunTint;\nuniform float uStarStrength;\nuniform float uWeatherClear;\nuniform float uRainStrength;\nvarying float vWindWave;\nvarying float vBladeT;\nvarying vec3 vMeadowWorld;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        float rootAo = mix(${mobile ? "0.72, 1.08" : "0.80, 1.14"}, smoothstep(0.0, 0.55, vBladeT));
        float meadowPatch = 0.94 + 0.08 * sin(vMeadowWorld.x * 0.24 + cos(vMeadowWorld.z * 0.21) * 1.4);
        vec3 viewDir = normalize(vMeadowWorld - cameraPosition);
        vec3 sunDir = normalize(uSunDirection);
        float translucency = pow(max(dot(viewDir, sunDir), 0.0), 2.4) * vBladeT * ${mobile ? "0.20" : "0.44"} * (1.0 - 0.65 * uStarStrength) * (0.20 + 0.80 * uWeatherClear);
        vec3 wetGrass = mix(vec3(1.0), vec3(0.80, 0.90, 0.88), uRainStrength * 0.50);
        diffuseColor.rgb = diffuseColor.rgb * rootAo * meadowPatch * wetGrass * (0.96 + 0.08 * vWindWave) + uSunTint * vec3(0.28, 0.46, 0.18) * translucency;
        const bool skipInactiveMeadowEffects = ${mobile};
        if (!skipInactiveMeadowEffects || valleyFrost > 0.0) {
          float frozenTip = valleyFrost * smoothstep(.38,.89,vBladeT) *
            (.73 + .27 * sin(vMeadowWorld.x*3.8+vMeadowWorld.z*4.4));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55,.68,.76), frozenTip * .78);
        }
      `);
    };
    material.customProgramCacheKey = () => "valley-meadow-fine-v2-" + strength + "-" + maxDist + "-" + fadeSpan + "-" + mobile;
    return material;
  }
  const genshinPlayerPos = { value: new T.Vector3() };
  const genshinSun = {
    uSunDir: atmosphereUniforms?.uSunDirection ?? { value: new T.Vector3(0.45, 0.72, 0.52).normalize() },
    uSunColor: atmosphereUniforms?.uSunTint ?? { value: new T.Color(0xfff0cc) },
  };
  function grassMaterial(emissive, emissiveIntensity, wind, range, fadeSpan) {
    const material = meadowFlutter(new T.MeshLambertMaterial({
      vertexColors: true, side: T.DoubleSide, emissive,
      emissiveIntensity: mobile ? 0.12 : emissiveIntensity,
    }), wind, range, fadeSpan);
    return mobile ? material : applyGenshinFoliageTranslucency(material, genshinSun);
  }
  const closeGrassMat = grassMaterial(0x4c783c, 0.30, 0.42, closeMeadowDistance, 6);
  const midGrassMat = grassMaterial(0x4e7a3e, 0.29, 0.38, midMeadowDistance, mobile ? 10 : 11);
  const farGrassMat = mobile ? null : grassMaterial(0x527c42, 0.28, 0.32, farMeadowDistance, 18);
  const lushDaisyMat = applyGenshinFoliageTranslucency(meadowFlutter(new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: 0x62704a, emissiveIntensity: 0.24,
  }), 0.30, midMeadowDistance, 10), genshinSun);
  const closeBlades = mobile ? 36 : 64;
  const midBlades = mobile ? 13 : 44;
  batch("lushCloseA", fineGrassGeometry(T, rng(31047), closeBlades, "close", mobile), closeGrassMat, closeMeadowTiles);
  batch("lushCloseB", fineGrassGeometry(T, rng(77419), closeBlades, "close", mobile), closeGrassMat, closeMeadowTiles);
  batch("lushMidA", fineGrassGeometry(T, rng(81023), midBlades, "mid", mobile), midGrassMat, midMeadowTiles);
  batch("lushMidB", fineGrassGeometry(T, rng(94117), midBlades, "mid", mobile), midGrassMat, midMeadowTiles);
  if (!mobile) batch("lushFar", fineGrassGeometry(T, rng(52891), 24, "far"), farGrassMat, farMeadowTiles);
  batch("meadowDaisies", meadowDaisiesGeometry(T, rng(66301), mobile ? 2 : 5), lushDaisyMat, midMeadowTiles);
  batch("fern", atlasCard(0, 1, "ground"), woodland);
  batch("grass", atlasCard(1, 1, "ground"), woodland);
  batch("lowLeaves", atlasCard(1, 0, "ground"), woodland);
  const groundLeaf = flutter(new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: 0x435333, emissiveIntensity: 0.15,
  }), 0.18, false, true, true);
  batch("woodSorrel", sorrelGeometry(T, rng(74261), false), groundLeaf, nearbyTiles);
  batch("woodSorrelBloom", sorrelGeometry(T, rng(61515), true), groundLeaf, nearbyTiles);
  batch("youngFern", brackenGeometry(T, rng(42196), 5, 9), groundLeaf, nearbyTiles);
  const forestGrass = meadowGeometry(T, rng(25183), true, mobile);
  batch("forestGrass", forestGrass, groundLeaf, nearbyTiles);
  const trailBlades = [
    forestGrass.clone().rotateY(.36).translate(-.14, 0, .06),
    meadowGeometry(T, rng(31857), true, mobile).rotateY(2.17).translate(.16, 0, -.07),
  ];
  batch("trailGrass", mergeGeometries(trailBlades), groundLeaf, nearbyTiles);
  trailBlades.forEach((blades) => blades.dispose());
  batch("meadowFlowers", wildflowerGeometry(T, rng(90487)), groundLeaf, nearbyTiles);
  const shrubShape = rng(52049);
  const shrubSprays = [];
  for (let i = 0; i < 12; i++) {
    const upper = i >= 7;
    const inner = i < 3;
    shrubSprays.push(broadleaf.clone()
      .scale(
        (inner ? 0.42 : 0.48) + shrubShape() * .28,
        (inner ? 0.40 : 0.46) + shrubShape() * .25,
        0.84,
      )
      .rotateZ(upper ? -.13 : -.46 - shrubShape() * .26)
      .translate(
        upper ? .14 + shrubShape() * .13 : (inner ? .12 : .28) + shrubShape() * .13,
        (upper ? .62 : inner ? .32 : .28) + shrubShape() * .22,
        0,
      )
      .rotateY(i * goldenAngle));
  }
  batch("understoryShrub", mergeGeometries(shrubSprays), woodland, groundTiles);
  shrubSprays.forEach((spray) => spray.dispose());
  const blossomPaint = flutter(new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: 0x684454, emissiveIntensity: 0.26,
  }), 0.055);
  batch("floweringSprigs", floweringSprig(T, rng(65381), mobile), blossomPaint, { viewBound: mobile ? 4 : 0 });
  const grassMask = new T.TextureLoader().load(new URL(grassMaskURL, import.meta.url).href);
  grassMask.anisotropy = atlas.anisotropy;
  tracked.add(grassMask);
  const grassPaint = flutter(new T.MeshLambertMaterial({
    alphaMap: grassMask, alphaTest: 0.44, side: T.DoubleSide,
    emissive: 0x4c542c, emissiveIntensity: 0.18, vertexColors: true,
  }), 0.26, false, false, true);
  for (let cell = 0; cell < 2; cell++) {
    const blades = [];
    for (const angle of [0.24, 1.53, 2.77]) {
      const card = new T.PlaneGeometry(0.78, 0.72, 1, 2);
      const uv = card.attributes.uv;
      const colors = [];
      for (let i = 0; i < uv.count; i++) {
        const tip = uv.getY(i);
        const shade = 0.40 + tip ** 0.71 * 0.60;
        colors.push(shade, shade * (0.9 + tip * 0.10), shade * (0.72 + tip * 0.28));
        uv.setXY(i, cell * 0.5 + (9 + uv.getX(i) * 494) / 1024, (9 + tip * 494) / 1024);
      }
      card.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      card.translate(0, 0.36, 0).rotateY(angle);
      blades.push(card);
    }
    const tuft = mergeGeometries(blades);
    blades.forEach((blade) => blade.dispose());
    batch("sedge" + cell, tuft, grassPaint);
  }
  batch("bracken", brackenGeometry(T, rng(93652)), flutter(new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: 0x29413a, emissiveIntensity: 0.11,
  }), 0.14), groundTiles);
  const mossShape = new T.IcosahedronGeometry(1, mobile ? 0 : 2);
  const mossPoints = mossShape.attributes.position;
  const mossColors = [];
  const mossColor = new T.Color();
  const mossDark = new T.Color(0x32584b), mossLight = new T.Color(0x88a467);
  for (let i = 0; i < mossPoints.count; i++) {
    const x = mossPoints.getX(i), y = mossPoints.getY(i), z = mossPoints.getZ(i);
    const mottling = 0.5 + Math.sin(x * 21 + y * 18) * Math.cos(z * 17 - x * 9) * 0.41;
    const nodule = 0.86 + mottling * 0.18;
    mossPoints.setXYZ(i, x * nodule, y * nodule, z * nodule);
    mossColor.copy(mossDark).lerp(mossLight, (y + 1) * mottling * 0.42);
    mossColors.push(mossColor.r, mossColor.g, mossColor.b);
  }
  mossShape.setAttribute("color", new T.Float32BufferAttribute(mossColors, 3));
  mossShape.computeVertexNormals();
  batch("mossPads", mossShape, new T.MeshLambertMaterial({ vertexColors: true }));

  const shadeCanvas = document.createElement("canvas");
  shadeCanvas.width = shadeCanvas.height = 48;
  const shadeContext = shadeCanvas.getContext("2d");
  const shade = shadeContext.createRadialGradient(24, 24, 1, 24, 24, 24);
  shade.addColorStop(0, "rgba(14,23,26,.54)");
  shade.addColorStop(0.36, "rgba(17,28,28,.29)");
  shade.addColorStop(1, "rgba(17,28,28,0)");
  shadeContext.fillStyle = shade;
  shadeContext.fillRect(0, 0, 48, 48);
  const shadeTexture = new T.CanvasTexture(shadeCanvas);
  tracked.add(shadeTexture);
  batch("contact", new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({
    map: shadeTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }));

  function distanceToLine(x, z, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  }

  const entranceTree = { x: -34.65, z: 20.8 };
  const riverTreeZ = 20.4;
  const riverTree = { x: riverX(riverTreeZ) + riverHalfWidth(riverTreeZ) + 4.8, z: riverTreeZ };
  const nearTreeZ = 9.5;
  const shoreTree = { x: riverX(nearTreeZ) - riverHalfWidth(nearTreeZ) - 1.05, z: nearTreeZ };

  function treeSpace(x, z) {
    const viewpoint = Math.hypot(x - seat.x, z - seat.z);
    const alignment = ((seat.x - x) * 0.78 + (z - seat.z) * 0.63) / Math.max(1, viewpoint);
    if (tarotStandClearance(x, z, 3.2) || gardenClearance(x, z, 1.4) ||
      corridorArtClearance(x, z, 1.4) || gardenSightClearance(x, z, .75)) return false;
    if (realmClearance(x, z) || Math.hypot(x - spawn.x, z - spawn.z) < 7.7 || nearPath(x, z) < 3.2) return false;
    if (Math.hypot(x - campPoints.fire[0], z - campPoints.fire[1]) < 7.8 ||
      [campPoints.seat, campPoints.craft, campPoints.hanging, campPoints.feeder, [warmTeapotPoint.x, warmTeapotPoint.z]]
        .some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 3.0)) return false;
    if (bankDistance(x, z) < 2.3 || viewpoint < 11 || (viewpoint < 55 && alignment > 0.81)) return false;
    if ([entranceTree, riverTree, shoreTree].some((tree) => Math.hypot(x - tree.x, z - tree.z) < 4.3)) return false;
    if (Math.abs(ground(x + 0.65, z) - ground(x - 0.65, z)) > 1.14 ||
      Math.abs(ground(x, z + 0.65) - ground(x, z - 0.65)) > 1.14) return false;
    if (distanceToLine(x, z, spawn.x, spawn.z, 1.8, -8) < 3.6) return false;
    if (distanceToLine(x, z, -24, 23, 1.8, -8) < 3.4) return false;
    return true;
  }

  const occupied = new Set();
  const pineColors = [0x3e5944, 0x394e3d, 0x517655, 0x3d5948, 0x657b59];
  const leafColors = [0x64804c, 0x758552, 0x536b46, 0x52684a, 0x8a965a, 0x756e45];
  const litterColors = [0x8f9c54, 0xb38148, 0xa66f4e, 0x806449, 0xc8a267, 0x926149];
  const lowerLeaf = new T.Color(0x415b40);
  const upperLeaf = new T.Color(0xa2a660);

  function conifer(x, y, z, height, leanX, leanZ, carrier, distant, aboveChime, random) {
    const canopy = "pineCanopy" + Math.min(2, Math.floor(random() * 3));
    const narrow = 0.20 + random() * 0.075;
    const yaw = random() * turn;
    if (distant) {
      // Keep the painted silhouette in the distance, where individual sprays
      // would disappear. Nearby trees use the folded branches below.
      const width = height * narrow * 2.28;
      const tint = carrier.clone().multiplyScalar(0.95);
      for (let view = 0; view < 3; view++) {
        put(canopy, x + leanX * 0.65, y + height * 0.61, z + leanZ * 0.65,
          width, height * 0.87, width, yaw + view * Math.PI / 3, tint, 0,
          leanX / height * -0.71);
      }
      return;
    }

    const key = "pine";
    const hand = random() > 0.5 ? 1 : -1;
    const layers = 7;
    for (let level = 0; level < layers; level++) {
      const portion = level / layers;
      const crown = 0.33 + portion * 0.65;
      if (aboveChime && crown < 0.58) continue;
      const sprays = 4;
      const reach = height * narrow * (1 - portion * 0.87) * (0.82 + 0.22 * Math.sin(Math.PI * portion));
      for (let spray = 0; spray < sprays; spray++) {
        const axis = yaw + hand * level * goldenAngle * 0.57 + (spray / sprays) * turn
          + (random() - 0.5) * 0.65;
        const length = reach * (0.61 + random() * 0.72);
        const originX = x + leanX * crown;
        const originZ = z + leanZ * crown;
        const rise = y + height * crown + (random() - 0.53) * height * 0.085;
        if (level < 4 && spray % 2 === 0) {
          const boughLen = length * 0.74;
          const bx = originX + Math.cos(axis) * boughLen;
          const bz = originZ - Math.sin(axis) * boughLen;
          const boughR = height * 0.011 * (1 - portion * 0.45);
          limb(originX, rise, originZ, bx, rise - boughLen * 0.16, bz, boughR, 0x9b867d);
        }
        const innerTint = carrier.clone().multiplyScalar(0.70 + random() * 0.20 + portion * 0.10);
        const tint = carrier.clone().multiplyScalar(0.84 + random() * 0.34 + portion * 0.14);
        put(key, originX, rise, originZ, length, length * (0.58 + random() * 0.37), length,
          axis, innerTint, -0.74 + random() * 0.85, -0.46 + random() * 0.38);
        if (spray % 2 === 0 && portion < 0.82) {
          const finger = length * 0.62;
          put(key, originX + Math.cos(axis) * length * 0.47, rise - length * 0.08,
            originZ - Math.sin(axis) * length * 0.47, finger, finger * 0.78, finger,
            axis + hand * (0.48 + random() * 0.45), tint, -0.41, -0.24);
        }
      }
    }
    for (let plume = 0; plume < 3; plume++) {
      const length = height * (0.08 + plume * 0.016);
      put(key, x + leanX * 0.96, y + height * (0.88 + plume * 0.018), z + leanZ * 0.96,
        length, length * 1.21, length, yaw + plume * goldenAngle, carrier, -0.28, 0.20);
    }
  }

  function broadCrown(x, y, z, height, leanX, leanZ, radius, carrier, wood, distant, aboveChime, random) {
    const key = distant ? "distantBroadleaf" : "broadleaf";
    const axis = random() * turn;
    const dominion = height * (0.20 + random() * 0.09);
    const clusters = distant ? 6 : 9;
    for (let i = 0; i < clusters; i++) {
      const portion = i / (clusters - 1);
      const angle = axis + i * goldenAngle + (random() - 0.5) * 0.6;
      const reach = dominion * (0.47 + random() * 0.66) * (1 - portion * 0.55);
      const attachment = 0.41 + portion * 0.36;
      const attachX = x + leanX * attachment;
      const attachZ = z + leanZ * attachment;
      const cx = attachX + Math.cos(angle) * reach;
      const cz = attachZ + Math.sin(angle) * reach;
      const cy = y + height * (0.54 + 0.43 * portion) + (random() - 0.55) * height * 0.13;
      if (aboveChime && portion < 0.32) continue;
      const tuft = height * (0.19 + random() * 0.12) * (1 - portion * 0.21);
      const sprays = distant ? 2 : 4;
      const tint = carrier.clone()
        .lerp(i % 3 === 0 ? lowerLeaf : upperLeaf, 0.15 + random() * 0.30)
        .multiplyScalar(0.86 + random() * 0.28);
      if (!distant && i < 6) {
        const midX = attachX + (cx - attachX) * 0.45;
        const midZ = attachZ + (cz - attachZ) * 0.45;
        const midY = y + height * attachment + (cy - (y + height * attachment)) * 0.63;
        const width = radius * (0.28 - portion * 0.10);
        limb(attachX, y + height * attachment, attachZ, midX, midY, midZ, width, wood);
        limb(midX, midY, midZ, cx, cy - tuft * 0.09, cz, width * 0.68, wood);
        // Secondary sub-branch fork spreading into the outer foliage cluster
        const forkAngle = angle + (i % 2 ? 0.62 : -0.62);
        const forkReach = reach * 0.46;
        limb(midX, midY, midZ,
          midX + Math.cos(forkAngle) * forkReach,
          midY + tuft * 0.34,
          midZ + Math.sin(forkAngle) * forkReach,
          width * 0.46, wood);
      }
      for (let k = 0; k < sprays; k++) {
        const yaw = angle + k * goldenAngle;
        const offset = tuft * (0.09 + random() * 0.23);
        const width = tuft * (0.72 + random() * 0.58);
        put(key, cx + Math.cos(yaw) * offset, cy + (random() - 0.40) * tuft * 0.43,
          cz + Math.sin(yaw) * offset, width, width * (0.81 + random() * 0.24), width,
          yaw, tint, (random() - 0.57) * 1.36, (random() - 0.5) * 1.16);
      }
    }
  }

  function ancientAlder(origin, heading, size, bankTree, seed) {
    const random = rng(seed);
    const blossomColor = new T.Color();
    const lilac = new T.Color("#bd96be"), blush = new T.Color("#ffd1cd");
    const base = ground(origin.x, origin.z);
    const c = Math.cos(heading), s = Math.sin(heading);
    const point = ([x, y, z]) => new T.Vector3(
      origin.x + size * (x * c - z * s), base + y * size,
      origin.z + size * (x * s + z * c),
    );
    const pieces = [];
    const sprays = [
      {
        shape: [[0, -0.31, 0], [0.10, 1.37, 0.26], [0.55, 3.19, 0.64],
          [1.05, 4.90, 1.14], [1.47, 6.91, 0.28], [2.23, 8.96, -0.60]],
        radii: [0.91, 0.66, 0.47, 0.33, 0.23, 0.065],
      },
      {
        shape: [[0.30, 2.52, 0.22], [0.84, 3.74, 2.08], [1.57, 4.49, 4.50],
          [2.86, 5.12, 6.80], [4.39, 5.52, 8.58], [4.72, 5.93, 9.43]],
        radii: [0.56, 0.46, 0.33, 0.24, 0.15, 0.04],
      },
      {
        shape: [[0.95, 3.96, 2.89], [0.39, 4.75, 4.22], [-0.54, 5.34, 5.61],
          [-1.14, 5.72, 6.57], [-1.96, 5.91, 6.93]],
        radii: [0.32, 0.23, 0.15, 0.09, 0.031],
      },
      {
        shape: [[2.72, 5.03, 6.30], [2.50, 5.91, 7.10], [2.12, 6.82, 7.77],
          [1.89, 7.56, 8.18]],
        radii: [0.21, 0.13, 0.075, 0.023],
      },
      {
        shape: [[1.07, 4.48, 0.85], [0.20, 5.31, -0.32], [-1.33, 5.83, -1.43],
          [-2.74, 6.22, -1.65], [-3.94, 6.38, -1.99]],
        radii: [0.34, 0.26, 0.19, 0.12, 0.036],
      },
      {
        shape: [[-1.27, 5.82, -1.41], [-2.22, 6.42, -0.55], [-3.16, 7.20, 0.38],
          [-4.07, 7.56, 0.62]],
        radii: [0.17, 0.11, 0.06, 0.021],
      },
      {
        shape: [[1.41, 6.39, 0.60], [2.75, 7.04, 1.52], [3.87, 7.48, 2.18],
          [4.92, 8.27, 2.78]],
        radii: [0.24, 0.16, 0.086, 0.028],
      },
    ];
    const curtain = new T.Color(bankTree ? 0x667b56 : 0x617951);
    const brightLeaf = new T.Color(bankTree ? 0xa8a774 : 0x929d65);
    const mossLight = new T.Color(bankTree ? 0xcad39d : 0xa1bc87);
    for (const [index, { shape, radii }] of sprays.entries()) {
      const curve = new T.CatmullRomCurve3(shape.map(point), false, "centripetal");
      pieces.push(windingLimb(T, curve, radii.map((radius) => radius * size), 15, 9, random() * turn));
      for (let clump = 0; clump < (index === 0 ? 6 : 8); clump++) {
        const portion = 0.40 + clump * (index === 0 ? 0.105 : 0.079);
        const anchor = curve.getPointAt(Math.min(1, portion));
        const direction = clump * goldenAngle + heading + random() * 0.45;
        const radius = size * (0.62 + random() * 1.06);
        const tint = curtain.clone().lerp(brightLeaf, Math.max(0, Math.min(1, anchor.y - base - 4) / 5))
          .multiplyScalar(0.73 + random() * 0.48);
        for (let angle = 0; angle < 4; angle++) {
          const orientation = direction + angle * goldenAngle;
          const reach = radius * (0.70 + random() * 0.58);
          if (bankTree && angle < (mobile || index % 3 === 0 ? 2 : 3)) {
            const length = reach * (1.00 + random() * 0.48);
            blossomColor.copy(lilac).lerp(blush, 0.18 + random() * 0.72);
            put("floweringSprigs", anchor.x, anchor.y + size * 0.14, anchor.z,
              length, length, length, orientation, blossomColor, random() * 0.78 - 0.38,
              random() * 0.67 - 0.22);
          } else {
            put("broadleaf", anchor.x + Math.cos(orientation) * radius * 0.53,
              anchor.y + size * (0.26 + random() * 0.73),
              anchor.z + Math.sin(orientation) * radius * 0.53, reach, reach * 0.80, reach,
              orientation, tint, -0.53 + random() * 0.87, -0.38 + random() * 0.75);
          }
        }
      }
      if (index === 0 || index === 6) continue;
      for (let pad = 0; pad < 9; pad++) {
        const t = 0.27 + random() * 0.63;
        const anchor = curve.getPointAt(t);
        const radius = (0.17 + random() * 0.29) * size;
        put("mossPads", anchor.x + (random() - 0.5) * 0.32,
          anchor.y + size * (0.17 + 0.19 * (1 - t)),
          anchor.z + (random() - 0.5) * 0.32, radius * 1.4, radius * 0.29, radius,
          random() * turn, mossLight, -0.10, 0.11);
      }
      for (let vine = 0; vine < 3; vine++) {
        const anchor = curve.getPointAt(0.50 + random() * 0.45);
        const fall = size * (0.38 + random() * 1.11);
        const side = (random() - 0.5) * 0.40;
        const strand = new T.CatmullRomCurve3([
          anchor,
          anchor.clone().add(new T.Vector3(side * 0.3, -fall * 0.31, 0.10)),
          anchor.clone().add(new T.Vector3(side * -0.6, -fall * 0.65, 0.19)),
          anchor.clone().add(new T.Vector3(side, -fall, 0.29)),
        ]);
        pieces.push(windingLimb(T, strand, [0.017, 0.014, 0.009, 0.004], 7, 4, random()));
        const tint = curtain.clone().multiplyScalar(0.74 + random() * 0.18);
        for (let node = 0; node < 5; node++) {
          const arm = 0.115 + random() * 0.19;
          const leaf = strand.getPointAt(0.1 + node * 0.16);
          put("lowLeaves", leaf.x, leaf.y, leaf.z, arm * 1.43, arm, arm,
            random() * turn, tint, Math.PI * 0.28, -0.47 + node * 0.17);
        }
      }
    }

    for (let root = 0; root < 7; root++) {
      const angle = heading + root * goldenAngle + (random() - 0.5) * 0.51;
      const reach = size * (1.57 + random() * 1.35);
      const rootPoints = [0, 0.31, 0.67, 1].map((t, i) => {
        const ax = origin.x + Math.cos(angle + i * 0.12) * reach * t;
        const az = origin.z + Math.sin(angle + i * 0.12) * reach * t;
        return new T.Vector3(ax, ground(ax, az) + size * [0.59, 0.28, 0.034, -0.07][i], az);
      });
      const curve = new T.CatmullRomCurve3(rootPoints);
      pieces.push(windingLimb(T, curve, [0.49, 0.31, 0.18, 0.045].map((radius) => radius * size),
        10, 8, random() * turn));
      for (let pad = 0; pad < 6; pad++) {
        const t = 0.33 + random() * 0.57;
        const rootSurface = curve.getPointAt(t);
        const radius = size * (0.12 + random() * 0.30);
        put("mossPads", rootSurface.x, rootSurface.y + size * (0.14 + (1 - t) * 0.17), rootSurface.z,
          radius * 1.35, radius * 0.36, radius * 0.87, angle + random() * 0.73, mossLight, 0.04, -0.12);
      }
    }

    const limbs = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    const trunk = new T.Mesh(limbs, barkMaterial);
    trunk.castShadow = trunk.receiveShadow = true;
    freezeLocalTransform(trunk);
    scene.add(trunk);
    colliders.push([origin.x, origin.z, size * 1.02]);
    put("contact", origin.x, base + 0.038, origin.z, size * 5.6, 1, size * 5.6, 0, 0xffffff);
  }

  ancientAlder(entranceTree, -0.06, 1.15, false, 85132);
  ancientAlder(riverTree, 1.78, 1.32, true, 31125);
  ancientAlder(shoreTree, -0.69, 0.84, true, 51893);
  function tree(x, z, height, deciduous) {
    if (!treeSpace(x, z)) return;
    const beyondTerrain = Math.abs(x) > landBounds.east || z < landBounds.north || z > landBounds.south;
    if (z > southStart && beyondTerrain) return;
    const cell = Math.round(x / 3.35) + "," + Math.round(z / 3.35);
    if (occupied.has(cell)) return;
    occupied.add(cell);
    const random = rng((Math.imul(Math.round(x * 172), 3674653) ^ Math.imul(Math.round(z * 313), 3406829)) >>> 0);
    const distant = Math.abs(x) > worldEdge.east + 1 || Math.abs(z) > -worldEdge.north + 3 || Math.hypot(x + 18, z - 14) > (mobile ? 80 : 94);
    const y = beyondTerrain ? 7 + Math.max(0, (Math.hypot(x, z) - 92) * 0.18) : ground(x, z);
    const heightScale = deciduous ? 0.83 : 1;
    const h = height * heightScale;
    const turnAngle = random() * turn;
    const leanX = (random() - 0.5) * h * (deciduous ? 0.21 : 0.12);
    const leanZ = (random() - 0.5) * h * (deciduous ? 0.17 : 0.10);
    const radius = h * (deciduous ? 0.031 : 0.026);
    const wood = deciduous ? 0xdbc8b9 : 0xb8a49c;
    if (distant) {
      limb(x, y - 0.17, z, x + leanX, y + h * 0.91, z + leanZ, radius, wood, true);
    } else {
      let px = x, py = y - 0.14, pz = z;
      for (const [step, taper] of [[0.25, 1], [0.50, 0.69], [0.73, 0.47], [0.92, 0.32]]) {
        const nx = x + leanX * step * step;
        const nz = z + leanZ * step;
        limb(px, py, pz, nx, y + h * step, nz, radius * taper, wood);
        px = nx;
        py = y + h * step;
        pz = nz;
      }
      for (let root = 0; root < 4; root++) {
        const angle = turnAngle + root * goldenAngle + random() * 0.45;
        const distance = radius * (2.3 + random() * 2.8);
        const bx = x + Math.cos(angle) * distance;
        const bz = z + Math.sin(angle) * distance;
        limb(x, y + radius * (0.62 + random() * 0.42), z, bx, ground(bx, bz) - 0.10, bz, radius * 0.46, wood);
      }
      if (random() < 0.62) {
        const snagAngle = turnAngle + random() * turn;
        const snagH = h * (0.28 + random() * 0.12);
        const snagReach = radius * (3.2 + random() * 2.5);
        limb(x + leanX * 0.12, y + snagH, z + leanZ * 0.12,
          x + Math.cos(snagAngle) * snagReach, y + snagH + snagReach * 0.52,
          z + Math.sin(snagAngle) * snagReach, radius * 0.24, wood);
      }
      colliders.push([x, z, radius + 0.24]);
      put("contact", x, y + 0.038, z, radius * 8, 1, radius * 8, 0, 0xffffff);
    }
    const aboveChime = chime && Math.hypot(x - chime.x, z - chime.z) < 4.05;
    const palette = deciduous ? leafColors : pineColors;
    const tint = new T.Color(palette[Math.floor(random() * palette.length)]);
    if (beyondTerrain) tint.lerp(new T.Color(deciduous ? 0x667e6b : 0x617b80), 0.52);
    if (deciduous) broadCrown(x, y, z, h, leanX, leanZ, radius, tint, wood, distant, aboveChime, random);
    else conifer(x, y, z, h, leanX, leanZ, tint, distant, aboveChime, random);
  }

  for (const [x, z, h, deciduous] of [
    [-38, 18, 14.5, false], [-33.2, 32.0, 14.4, true], [-28, 15, 13.7, false],
    [-22, 30.5, 14.2, true], [-17, 15.5, 12.4, false], [-8, 32, 11.2, true],
    [-45.5, 36, 15.5, false], [-51, 26, 16.2, false], [-51, 13, 12.9, true],
    [-12, 12, 13.5, true], [20, 0, 14.0, true], [22, -28, 12.2, true],
    [-21.7, -38.5, 13.7, true], [-16.5, -48.1, 13.0, true], [-35.3, -5.1, 16.4, false],
    [-32.1, 20.1, 9.0, false], [-26.8, 17.8, 10.2, true], [-20.4, 18.3, 7.8, false],
    [-14.8, 18.1, 9.8, true], [-18.2, 28.0, 8.1, true], [-10.0, 28.9, 8.5, false],
    [17.7, -25.8, 10.1, false], [13.2, -21.5, 8.7, true], [24.1, -15.7, 9.6, false],
    [14.1, -13.7, 8.2, true], [19.1, -3.8, 10.3, false], [30.2, -5.7, 12.6, true],
    [14.6, 9.8, 10.3, false], [25.6, -29.8, 10.4, true], [31.3, -14.9, 12.1, false],
  ]) tree(x, z, h, deciduous);

  // Grove density and species follow related patches. A sweep of copper crowns
  // marks the exposed bank and ridge while the shaded woods stay evergreen.
  for (let i = 0; i < (mobile ? 1680 : 2300); i++) {
    const x = (layout() - 0.5) * 268, z = (layout() - 0.5) * 242;
    const inside = Math.abs(x) < worldEdge.east + 1 && Math.abs(z) < -worldEdge.north + 3;
    const wave = Math.sin(x * 0.16 + z * 0.065) * Math.cos(z * 0.13 - x * 0.029);
    const highBank = Math.cos(x * 0.055 + z * 0.076);
    const inOpenVale = inside && x > -22 && x < 9 && z > -1 && z < 31;
    const coverage = inOpenVale ? 0.30 : inside ? 0.55 + wave * 0.23 : 0.83 + wave * 0.13;
    const choose = layout();
    const stature = 6.8 + layout() ** 0.79 * 10.6;
    const deciduous = layout() < 0.30 + highBank * 0.15 + (inside && x > -15 ? 0.10 : 0);
    if (choose < coverage) tree(x, z, stature, deciduous);
  }

  const canopyTile = 6;
  const canopy = new Map();
  for (const [x, z] of colliders) {
    const key = Math.floor(x / canopyTile) + "," + Math.floor(z / canopyTile);
    if (!canopy.has(key)) canopy.set(key, []);
    canopy.get(key).push([x, z]);
  }

  function canopyCover(x, z) {
    const col = Math.floor(x / canopyTile), row = Math.floor(z / canopyTile);
    let closest = canopyTile ** 2;
    for (let j = row - 1; j <= row + 1; j++) {
      for (let i = col - 1; i <= col + 1; i++) {
        for (const [tx, tz] of canopy.get(i + "," + j) ?? []) {
          closest = Math.min(closest, (x - tx) ** 2 + (z - tz) ** 2);
        }
      }
    }
    return 1 - Math.sqrt(closest) / canopyTile;
  }

  function moisture(x, z, river) {
    const wetBank = clamp(1 - (river - 0.4) / 7, 0, 1);
    const sheltered = canopyCover(x, z) * .58 + clamp((-x - 17) / 34, 0, 1) * .31;
    const hollow = Math.cos(x * .53 + Math.sin(z * .6)) * Math.sin(z * .39 - x * .18);
    return clamp(Math.max(wetBank, sheltered) + hollow * .15, 0, 1);
  }

  function occupiedGround(x, z, tallPlants = true) {
    const vistaCrest = x > -22 && x < -9 && z > 27 && gardenSightClearance(x, z, -1.5);
    const padding = tallPlants ? .16 : .035;
    // Keep the entire tuft clear of the paving, including blades leaning in from the verge.
    return vistaCrest || gardenClearance(x, z, padding) || corridorArtClearance(x, z, .85) ||
      bridgeDeck(x, z) !== null || onFishingDeck(x, z) ||
      Math.hypot(x - seat.x, z - seat.z) < 2.4 ||
      Math.hypot(x - campPoints.fire[0], z - campPoints.fire[1]) < (tallPlants ? 2.6 : 1.65) ||
      [campPoints.seat, campPoints.craft, campPoints.hanging, campPoints.feeder, [warmTeapotPoint.x, warmTeapotPoint.z]]
        .some(([cx, cz]) => Math.hypot(x - cx, z - cz) < (tallPlants ? 1.55 : .95)) ||
      (tallPlants && tarotStandClearance(x, z, .55));
  }

  function clusters(x, z, size, isFern, tint, random, pathDistance) {
    const key = isFern ? "fern" : "grass";
    const yaw = random() * turn;
    const width = size * (isFern ? 1.28 : 0.79);
    const y = ground(x, z) - 0.035;
    if (!isFern && pathDistance < 3.8) {
      put("forestGrass", x, y, z, size * 1.11, size, size, yaw, tint);
      return;
    }
    put(key, x, y, z, width, size, width, yaw, tint, 0.10, (random() - 0.5) * 0.19);
    if (isFern || size > .36) {
      put(key, x, y, z, width * 0.88, size * 0.90, width, yaw + 1.44, tint, -0.11, -0.07);
    }
  }

  const understory = rng(927314);
  const fernTint = new T.Color(0x6f8753);
  const strawTint = new T.Color(0xa1976c);
  const thickets = [
    [-39, 24, 5.8, 1], [-36, 32, 7.0, 1], [-28, 19, 6.3, 1], [-19, 26, 7.6, 0],
    [-9, 26, 8.6, 0], [6, 17, 6.6, 0], [-4, 2, 7.3, 1], [-4, -16, 8.5, 0],
    [17, -16, 9.3, 0], [-37, -12, 10, 1], [-20, -41, 7.6, 0], [9, -46, 10, 0],
    [33, -31, 7.7, 0], [34, -40, 5.6, 0], [-26, 39, 9, 1], [-51, 6, 9, 1],
    [11, -15.0, 5.2, 1], [18, -23.2, 7.2, 1], [22.3, -6.7, 6.3, 1],
    [23.6, 8.9, 7.6, 1], [20.8, 18.6, 6.8, 1], [33.1, 21.4, 5.5, 1],
  ];
  thickets.forEach(([cx, cz, radius, humidity]) => {
    for (let i = 0; i < (mobile ? 77 : 144); i++) {
      const angle = understory() * turn;
      const reach = radius * Math.sqrt(understory());
      const x = cx + reach * Math.cos(angle), z = cz + reach * Math.sin(angle) * 0.76;
      const river = bankDistance(x, z);
      const gap = nearPath(x, z);
      if (gap < 1.42 || river < 0.34 || occupiedGround(x, z)) continue;
      if (gap > 2.25 && Math.sin(x * 1.57 + z * 0.62) * Math.cos(z * 0.96 - x * 0.54) < -0.36) continue;
      const wet = moisture(x, z, river);
      const isFern = understory() < .12 + wet * .65 + humidity * .12;
      const size = 0.22 + understory() ** 1.5 * (isFern ? 0.57 : 0.72);
      const tint = (isFern ? fernTint : strawTint).clone().multiplyScalar(0.72 + understory() * 0.51);
      clusters(x, z, size, isFern, tint, understory, gap);
    }
  });
  for (let i = 0; i < (mobile ? 840 : 1430); i++) {
    const x = (understory() - 0.5) * 148, z = (understory() - 0.5) * 133;
    const gap = nearPath(x, z), river = bankDistance(x, z);
    if (gap < 1.66 || river < 0.64 || occupiedGround(x, z)) continue;
    const isFern = understory() < .12 + moisture(x, z, river) * .76;
    const tint = (isFern ? fernTint : strawTint).clone().multiplyScalar(0.67 + understory() * 0.40);
    clusters(x, z, 0.17 + understory() ** 1.9 * 0.44, isFern, tint, understory, gap);
  }

  // The footpaths open through layered banks of wet foliage. Patches have
  // irregular gaps to keep the earthen line and branches recognizable in shade.
  const pathPlants = rng(42178);
  const brightFern = new T.Color(0xa4ad69);
  const shadedFern = new T.Color(0x5e7851);
  const sorrelColors = [0xd8dab5, 0xb5c496, 0xc1d4a9, 0xeddbb2].map((color) => new T.Color(color));
  const flowerColors = [0xd6d6c5, 0xd5bee3, 0xa5a8d7, 0xb3bfd8].map((color) => new T.Color(color));
  function plantSorrel(x, z, size, flower) {
    const patch = Math.sin(x * .85 + z * .64) * Math.cos(z * .42 - x * .64);
    const color = sorrelColors[Math.floor(flower * sorrelColors.length)];
    const kind = flower < .21 && patch > -.3 ? "woodSorrelBloom" : "woodSorrel";
    put(kind, x, ground(x, z) - .009, z, size, size, size, turn * flower, color);
  }
  function nearMoment(x, z) {
    return Math.hypot(x - trailMoments.dew.x, z - trailMoments.dew.z) < 1.28 ||
      (chime && Math.hypot(x - chime.x, z - chime.z) < 1.75);
  }
  function plantFlower(x, z, size, yaw, tint) {
    put("meadowFlowers", x, ground(x, z), z, size, size, size, yaw, tint);
  }
  const flowers = rng(95327);
  for (const { x: cx, z: cz } of flowerPatches) {
    plantFlower(cx, cz, 1, flowers() * turn, flowerColors[0]);
    for (let i = 0; i < (mobile ? 14 : 24); i++) {
      const angle = flowers() * turn, reach = .44 + flowers() ** .8 * 1.75;
      const x = cx + reach * Math.cos(angle), z = cz + reach * Math.sin(angle) * .83;
      if (nearPath(x, z) < 1.47 || occupiedGround(x, z) || bankDistance(x, z) < 1.15) continue;
      plantFlower(x, z, .48 + flowers() * .64, angle, flowerColors[i % flowerColors.length]);
    }
  }
  for (const route of paths) {
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1];
      const [bx, bz] = route[i];
      const dx = bx - ax, dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      const count = Math.ceil(length * (mobile ? 2.65 : 4.45));
      for (let n = 0; n < count; n++) {
        const blend = pathPlants();
        const side = pathPlants() < 0.51 ? 1 : -1;
        const offset = side * (1.25 + pathPlants() ** 1.7 * 4.25);
        const x = ax + dx * blend - dz * offset / length;
        const z = az + dz * blend + dx * offset / length;
        const seam = Math.cos(x * 0.86 + z * 0.49) * Math.cos(z * 1.37 - x * 0.18);
        const distance = nearPath(x, z), river = bankDistance(x, z);
        if (distance < 1.28 || river < 0.54 || occupiedGround(x, z) || nearMoment(x, z)) continue;
        if (seam < -0.39 && pathPlants() > 0.18) continue;
        const wet = moisture(x, z, river);
        const color = shadedFern.clone().lerp(brightFern, (1 - wet) * .48 + pathPlants() * .34);
        color.multiplyScalar(0.61 + pathPlants() * 0.58);
        const size = (0.27 + pathPlants() ** 1.35 * 0.72) * (.77 + wet * .39);
        const choice = pathPlants();
        if (wet > .40 && choice < .13 && size > .57 && distance > 1.90) {
          const width = size * (0.92 + pathPlants() * 0.45);
          put("bracken", x, ground(x, z) - 0.025, z, width, size, width,
            pathPlants() * turn, color);
        } else if (wet > .35 && choice < .30 && distance > 1.49) {
          plantSorrel(x, z, size * 1.4 + .13, pathPlants());
        } else if (wet > .26 && choice < .43 && distance > 1.55) {
          put("youngFern", x, ground(x, z) - .012, z, size * 1.08, size, size,
            pathPlants() * turn, color.clone().multiplyScalar(1.30));
        } else {
          const isFern = wet > .36 && distance > 1.65 && choice < .45 + wet * .3;
          const tint = isFern ? color : strawTint.clone().lerp(color, wet * .65);
          clusters(x, z, size, isFern, tint, pathPlants, distance);
        }
      }
    }
  }

  for (const [cx, cz, size] of [
    [-43.7, 25.4, 1.37], [-39.2, 24.4, 1.35], [-36.4, 27.9, 1.34], [-34.7, 22.7, 1.28],
    [-30.2, 25.6, 1.35], [-25.9, 20.5, 1.22], [-18.4, 20.8, 1.20], [-13.6, 26.2, 1.32],
    [-3.6, 11.0, 0.99], [-5.1, -4.0, 1.14], [4.8, -13.0, 1.18], [-22.7, -40.5, 1.32],
    [riverTree.x - 1.2, riverTree.z + 1.3, 1.43], [riverTree.x + 1.8, riverTree.z - 1.9, 1.27],
  ]) {
    for (let i = 0; i < 3; i++) {
      const x = cx + (pathPlants() - 0.5) * 1.43, z = cz + (pathPlants() - 0.5) * 1.31;
      if (nearPath(x, z) < 1.66 || bankDistance(x, z) < 0.48 || nearMoment(x, z) || occupiedGround(x, z)) continue;
      const width = size * (0.92 + pathPlants() * 0.43);
      const tint = shadedFern.clone().lerp(brightFern, 0.45 + pathPlants() * 0.44);
      put("bracken", x, ground(x, z) - 0.025, z, width,
        size * (0.65 + pathPlants() * 0.34), width, pathPlants() * turn, tint);
    }
  }
  // Tufts at the path edge bridge the gaps between the larger ground plants.
  const shoulder = rng(83419);
  const shoulderTint = new T.Color(), shoulderGreen = new T.Color("#879a5e"), shoulderGold = new T.Color("#aba06f");
  for (const route of paths.slice(0, 2)) {
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      const highGround = ground((ax + bx) * .5, (az + bz) * .5) > 5.2;
      const count = Math.ceil(length * (highGround ? 1.58 : 1.15));
      for (const side of [-1, 1]) {
        for (let n = 0; n < count; n++) {
          const t = (n + shoulder()) / count;
          const offset = side * (1.20 + shoulder() ** (highGround ? 1.45 : 1) * .96);
          const x = ax + t * dx - offset * dz / length, z = az + t * dz + offset * dx / length;
          const river = bankDistance(x, z);
          const trail = nearPath(x, z);
          if (trail < 1.19 || river < .54 || nearMoment(x, z) || occupiedGround(x, z)) continue;
          const open = 1 - moisture(x, z, river);
          const width = .88 + shoulder() * .49, height = .39 + shoulder() * .36;
          const tint = shoulderTint.copy(shoulderGreen).lerp(shoulderGold, open * .74)
            .multiplyScalar(.75 + shoulder() * .34);
          const kind = shoulder(), heading = shoulder();
          if (trail > 1.42 && kind < .12 + (1 - open) * .38) {
            plantSorrel(x, z, .59 + width * .43, heading);
          } else {
            put("trailGrass", x, ground(x, z) - .028, z, width, height, width, heading * turn, tint);
          }
        }
      }
    }
  }

  // Group shrubs beyond the path edge and leave the overlook's immediate sightline clear.
  const shrubs = rng(329501);
  const shrubTint = new T.Color(), shrubShade = new T.Color("#53714a"), shrubSun = new T.Color("#798b4f");
  const hillside = [
    [17.5, -18.8, 4.4], [22.6, -14.3, 4.5], [25.8, -24.5, 5.1],
    [29.7, -18.5, 4.0], [33.9, -32.8, 4.6], [39.6, -29.2, 4.6],
  ];
  for (const [cx, cz, radius] of [...thickets, ...hillside]) {
    for (let i = 0; i < (mobile ? 11 : 16); i++) {
      const angle = shrubs() * turn, reach = radius * Math.sqrt(shrubs());
      const x = cx + Math.cos(angle) * reach, z = cz + Math.sin(angle) * reach * .78;
      const river = bankDistance(x, z), distance = Math.hypot(x - seat.x, z - seat.z);
      const facesValley = (seat.x - x) * .78 + (z - seat.z) * .63 > distance * .83;
      if (distance < 4.2 || (distance < 11 && facesValley) || nearPath(x, z) < 2.25 || river < .90 ||
        nearMoment(x, z) || occupiedGround(x, z) || canopyCover(x, z) > .83 ||
        flowerPatches.some((patch) => Math.hypot(x - patch.x, z - patch.z) < 2.0)) continue;
      const width = .72 + shrubs() * .64, height = .56 + shrubs() * .88;
      const tint = shrubTint.copy(shrubSun).lerp(shrubShade, moisture(x, z, river))
        .multiplyScalar(.78 + shrubs() * .42);
      const sy = ground(x, z) - .041;
      put("understoryShrub", x, sy, z, width, height, width, angle, tint);
      put("shrubWood", x, sy, z, width, height, width, angle, 0xb2a392);
    }
  }

  const sedgeTint = new T.Color(), sedgeGreen = new T.Color("#839458"), sedgeGold = new T.Color("#ceb477");
  const sedge = rng(71428);
  for (const route of paths) {
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      for (let n = 0; n < Math.ceil(length * (mobile ? 3.1 : 5.15)); n++) {
        const t = sedge(), side = sedge() < .5 ? -1 : 1;
        const offset = side * (1.09 + sedge() ** 1.65 * 3.9);
        const x = ax + t * dx - offset * dz / length;
        const z = az + t * dz + offset * dx / length;
        const trail = nearPath(x, z), river = bankDistance(x, z);
        if (trail < 1.12 || nearMoment(x, z) || river < 0.48 || occupiedGround(x, z)) continue;
        const seam = Math.sin(x * .91 - z * .78) * Math.cos(z * 1.09 + x * .21);
        if (seam < -.38 && sedge() > .24) continue;
        const open = 1 - moisture(x, z, river);
        const tint = sedgeTint.copy(sedgeGreen).lerp(sedgeGold, open * .77).multiplyScalar(.70 + sedge() * .43);
        const size = (0.24 + sedge() ** 1.3 * .69) * (.47 + .53 * clamp(trail - 1.1, 0, 1));
        const kind = sedge(), heading = sedge();
        if (kind < .27 && open < .63 && trail > 1.54) {
          plantSorrel(x, z, .53 + size * .75, heading);
        } else {
          const grass = kind > .86 && trail > 2.25 ? "sedge" + Math.floor(heading * 2) : "forestGrass";
          put(grass, x, ground(x, z) - .015, z, size * 1.08, size, size, heading * turn, tint);
        }
      }
    }
  }
  const reeds = meadowGeometry(T, rng(31791));
  batch("reeds", reeds, applyGenshinGpuFoliage(
    applyGenshinFoliageTranslucency(
      flutter(new T.MeshLambertMaterial({
        side: T.DoubleSide, vertexColors: true, emissive: 0x51422a, emissiveIntensity: 0.20,
      }), 0.32, false, false, true),
      genshinSun,
    ),
    { uTime: time, uPlayerPos: genshinPlayerPos, uWindStrength: { value: 0.16 }, uFadeStart: { value: 48.0 }, uFadeEnd: { value: 78.0 } },
  ), groundTiles);
  const accents = rng(89112);
  for (let i = 0; i < (mobile ? 135 : 248); i++) {
    const z = -39 + accents() * 107;
    const bank = accents() > 0.5 ? 1 : -1;
    const x = riverX(z) + bank * (riverHalfWidth(z) + 0.28 + accents() * 2.9);
    if (nearPath(x, z) < 1.50 || ground(x, z) < 0.03 || occupiedGround(x, z)) continue;
    if (Math.sin(z * 0.67 + bank + 1.3) < -0.04 && accents() > 0.16) continue;
    const height = 0.42 + accents() * 0.53;
    put("reeds", x, ground(x, z), z, height, height, height,
      -0.75 + accents() * 1.28, bank > 0 ? 0xe6cca2 : 0xaab998);
  }
  for (const [cx, cz] of [[-17, -43], [-12, -36], [32, -32], [34, -29], [40, -29], [35, -41], [11.8, 15.5]]) {
    for (let i = 0; i < (mobile ? 23 : 38); i++) {
      const x = cx + (accents() - 0.5) * 4.7, z = cz + (accents() - 0.5) * 4.2;
      const height = 0.28 + accents() ** 1.6 * 0.55;
      if (nearPath(x, z) < 1.61 || Math.hypot(x - seat.x, z - seat.z) < 2.75 || occupiedGround(x, z)) continue;
      if (chime && Math.hypot(x - chime.x, z - chime.z) < 0.54) continue;
      put("reeds", x, ground(x, z), z, height, height, height,
        -0.63 + accents() * 1.12, i % 3 === 0 ? 0xdab993 : 0xb59c78);
    }
  }
  // Dry bunchgrasses gather on exposed shoulders above the forest floor.
  for (const [cx, cz, span] of [
    [21.2, -20.5, 1.45], [24.4, -16.6, 1.2], [25.2, -22.8, 1.6],
    [27.6, -18.9, 1.45], [30.1, -27.5, 1.35],
  ]) {
    for (let i = 0; i < (mobile ? 8 : 14); i++) {
      const angle = accents() * turn, reach = accents() ** .8 * span;
      const x = cx + reach * Math.cos(angle), z = cz + reach * Math.sin(angle) * .67;
      if (nearPath(x, z) < 1.72 || occupiedGround(x, z)) continue;
      const height = .37 + (1 - reach / span) * .29 + accents() * .14;
      put("reeds", x, ground(x, z) - .019, z, height * 1.12, height, height,
        angle, i % 3 === 0 ? 0xcdb98c : 0xa99b69);
    }
  }

  const litterMaterial = new T.MeshLambertMaterial({
    side: T.DoubleSide, vertexColors: true,
  });
  batch("leafLitter", fallenLeaf(T), litterMaterial, groundTiles);
  batch("leafDrift", leafDrift(T, mobile), litterMaterial, nearbyTiles);
  const litter = rng(39271);
  function placeLitter(x, z, kind, size) {
    const yaw = litter() * turn, dx = Math.cos(yaw) * .36, dz = Math.sin(yaw) * .36;
    const roll = Math.atan2(ground(x + dx, z - dz) - ground(x - dx, z + dz), .72);
    const pitch = -Math.atan2(ground(x + dz, z + dx) - ground(x - dz, z - dx), .72);
    if (Math.abs(roll) + Math.abs(pitch) > .67) return;
    const tint = litterColors[Math.floor(litter() * litterColors.length)];
    put(kind, x, ground(x, z) + .028, z, size, size, size, yaw, tint,
      pitch + (litter() - .5) * .13, roll + (litter() - .5) * .12);
  }
  for (const route of paths) {
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      const count = Math.ceil(length * (mobile ? 1.45 : 2.65));
      for (let n = 0; n < count; n++) {
        const t = litter();
        const offset = (.48 + litter() ** .57 * 3.42) * (litter() < .5 ? -1 : 1);
        const x = ax + dx * t - dz * offset / length;
        const z = az + dz * t + dx * offset / length;
        if (bankDistance(x, z) < .76 || occupiedGround(x, z)) continue;
        const patch = Math.sin(x * 1.21 - z * .86) * Math.cos(z * .42 + x * .24);
        if (patch < -.29 && litter() > .27) continue;
        const drift = nearPath(x, z) > .96 && canopyCover(x, z) > .36 && litter() < .57;
        placeLitter(x, z, drift ? "leafDrift" : "leafLitter", .09 + litter() ** 1.37 * .17);
      }
    }
  }
  // Fallen leaves collect at roots where the first rain washes the trail clear.
  for (const trees of canopy.values()) {
    for (const [tx, tz] of trees) {
      if (nearPath(tx, tz) > (mobile ? 7 : 10)) continue;
      for (let i = 0; i < (mobile ? 3 : 5); i++) {
        const angle = litter() * turn, distance = .75 + litter() * 2.2;
        const x = tx + Math.cos(angle) * distance, z = tz + Math.sin(angle) * distance;
        if (nearPath(x, z) < 1.22 || bankDistance(x, z) < 1.14 || occupiedGround(x, z)) continue;
        placeLitter(x, z, "leafDrift", .14 + litter() * .16);
      }
    }
  }

  // Three-tier distance-adaptive meadow grass carpet:
  // 1) Close (0-20m): ultra-dense 0.48m grid of 48-blade slender tufts (~210+ blades/m2)
  // 2) Mid   (0-44m): medium-dense 0.78m grid of 34-blade tufts bridging to mid slopes
  // 3) Far   (0-96m): sparse 1.38m grid keeping distant hillsides lush with low GPU cost
  const carpetRand = rng(448209);
  const grassRich = new T.Color(mobile ? "#789159" : "#589e50");
  const grassSun = new T.Color(mobile ? "#91a664" : "#86c25c");
  const grassShade = new T.Color("#427b48");
  const grassCool = new T.Color("#4e945f");
  const carpetColor = new T.Color();
  const daisyTints = [
    new T.Color("#ffffff"),
    new T.Color("#fffce8"),
    new T.Color("#f0f8ff"),
    new T.Color("#fff5da"),
  ];

  function populateMeadowLayer(step, tier, zStart = null, zEnd = null, random = carpetRand) {
    const northBound = -worldEdge.north - 3;
    const southBound = worldEdge.south - 3;
    const xBound = worldEdge.east - 3;
    const gzMin = zStart !== null ? zStart : -Math.floor(northBound);
    const gzMax = zEnd !== null ? zEnd : southBound;
    for (let gx = -Math.floor(xBound); gx <= xBound; gx += step) {
      for (let gz = gzMin; gz <= gzMax; gz += step) {
        const x = gx + (random() - 0.5) * step * 0.90;
        const z = gz + (random() - 0.5) * step * 0.90;
        const zLimit = z < 0 ? northBound : southBound;
        if ((x / xBound) ** 6 + (z / zLimit) ** 6 >= 0.96) continue;
        const river = bankDistance(x, z);
        const trail = nearPath(x, z);
        if (river < 0.24 || trail < 1.06 || occupiedGround(x, z, false) || nearMoment(x, z)) continue;
        const y = ground(x, z);
        if (y < 0.08) continue;
        const dxSlope = (ground(x + 0.65, z) - y) * 2;
        const dzSlope = (ground(x, z + 0.65) - y) * 2;
        if (Math.hypot(dxSlope, dzSlope) > 1.75) continue;

        const shadeCover = canopyCover(x, z);
        const inClearing = tarotStandClearance(x, z);
        const trailEdge = clamp((trail - 1.06) / 0.85, 0.40, 1.0) * (inClearing ? .25 : 1);
        const wavePatch = 0.5 + 0.5 * Math.sin(x * 0.14 + z * 0.11 + Math.sin(z * 0.23));
        const openSun = clamp((1 - shadeCover) * (0.45 + 0.55 * wavePatch), 0, 1);
        const yaw = random() * turn;
        const pitch = clamp(-Math.atan2(dzSlope, 1.3) * 0.50, -0.38, 0.38);
        const roll = clamp(Math.atan2(dxSlope, 1.3) * 0.50, -0.38, 0.38);

        carpetColor.copy(grassRich)
          .lerp(grassSun, openSun * 0.66)
          .lerp(grassShade, shadeCover * 0.52)
          .lerp(grassCool, clamp((3.2 - river) / 3.2, 0, 0.52))
          .multiplyScalar(0.87 + random() * 0.24);

        if (tier === "close") {
          const wS = (mobile ? 1.42 : 0.92) * (0.85 + random() * 0.34);
          const hS = ((mobile ? 0.69 : 0.78) + random() * 0.46) * trailEdge * (0.86 + openSun * 0.26);
          const variant = random() < 0.5 ? "lushCloseA" : "lushCloseB";
          put(variant, x, y - 0.04, z, wS, hS, wS, yaw, carpetColor, pitch, roll);
        } else if (tier === "mid") {
          const wS = (mobile ? 1.31 : 1.00) * (0.86 + random() * 0.36);
          const hS = ((mobile ? 0.56 : 0.76) + random() * 0.46) * trailEdge * (0.84 + openSun * 0.28);
          const variant = random() < 0.5 ? "lushMidA" : "lushMidB";
          put(variant, x, y - 0.04, z, wS, hS, wS, yaw, carpetColor, pitch, roll);

          const flowerChance = (0.14 + openSun * 0.18) * (trail > 1.30 ? 1 : 0.45) * (mobile ? 0.28 : 1);
          if (random() < flowerChance) {
            const fScale = (0.75 + random() * 0.48) * trailEdge;
            const fTint = daisyTints[Math.floor(random() * daisyTints.length)];
            put("meadowDaisies", x + (random() - 0.5) * 0.38, y - 0.02, z + (random() - 0.5) * 0.38,
              fScale, fScale * (0.88 + openSun * 0.24), fScale, random() * turn, fTint, pitch, roll);
          }
        } else {
          const wS = 1.18 * (0.88 + random() * 0.38);
          const hS = (0.74 + random() * 0.40) * trailEdge * (0.82 + openSun * 0.28);
          put("lushFar", x, y - 0.045, z, wS, hS, wS, yaw, carpetColor, pitch, roll);
        }
      }
    }
  }
  function flushBatches(filterNames = null) {
    const added = [];
    for (const [name, data] of batches) {
      if (filterNames && !filterNames.has(name)) continue;
      tracked.add(data.geometry);
      tracked.add(data.material);
      if (!data.entries.length) continue;
      const tiles = new Map();
      for (const entry of data.entries) {
        const position = entry[0].elements;
        const key = data.tile ? Math.floor(position[12] / data.tile) + "," + Math.floor(position[14] / data.tile) : "";
        if (!tiles.has(key)) tiles.set(key, []);
        tiles.get(key).push(entry);
      }
      data.entries.length = 0;
      for (const entries of tiles.values()) {
        const mesh = new T.InstancedMesh(data.geometry, data.material, entries.length);
        mesh.name = name;
        entries.forEach(([matrix, tint], index) => {
          mesh.setMatrixAt(index, matrix);
          mesh.setColorAt(index, tint);
        });
        mesh.castShadow = data.shadow;
        mesh.receiveShadow = true;
        if (data.depth) mesh.customDepthMaterial = data.depth;
        if (data.material.transparent) mesh.renderOrder = 1;
        mesh.computeBoundingSphere();
        if (data.tile) mesh.boundingSphere.radius += .30;
        if (data.meadow) {
          meadowCompactors.set(mesh, createMeadowDistanceCompactor(mesh, meadowFadeDistance[data.meadow]));
        }
        if (data.viewBound) {
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          mesh.instanceColor.setUsage(T.DynamicDrawUsage);
          viewCompactors.push(new InstancedFrustumCompactor(mesh, data.viewBound, 580));
        }
        if (data.nearby) detailMeshes.push(mesh);
        if (data.meadow === "close") closeMeadowMeshes.push(mesh);
        if (data.meadow === "mid") midMeadowMeshes.push(mesh);
        if (data.meadow === "far") farMeadowMeshes.push(mesh);
        freezeLocalTransform(mesh);
        if (/^(?:distant)?(?:wood|broadleaf|conifer|pine|spray|canopy|crown)/i.test(name)) {
          markForWaterReflection(mesh, false);
        }
        scene.add(mesh);
        added.push(mesh);
      }
    }
    return added;
  }

  // Mobile hillsides use the forest floor material. Desktop still streams dense grass over its far layer.
  if (!mobile) populateMeadowLayer(1.38, "far");
  flushBatches();

  const mountedMeadowSlices = new Set();
  const closeSplitZ = 38;
  const closeBatchNames = new Set(["lushCloseA", "lushCloseB"]);
  const midBatchNames = new Set(["lushMidA", "lushMidB", "meadowDaisies"]);
  function mountMeadow(sliceId) {
    if (mountedMeadowSlices.has(sliceId)) return [];
    mountedMeadowSlices.add(sliceId);
    const closeStep = mobile ? 0.84 : 0.48;
    const midStep = mobile ? 1.55 : 0.78;
    let added = [];
    if (sliceId === "mid" || sliceId === "mid-south" || sliceId === "mid-lake") {
      const [start, end, seed] = sliceId === "mid" ? [null, closeSplitZ, 448211]
        : sliceId === "mid-south" ? [closeSplitZ + midStep, 72, 448213] : [72 + midStep, null, 448217];
      populateMeadowLayer(midStep, "mid", start, end, rng(seed));
      added = flushBatches(midBatchNames);
    } else if (sliceId === "close-north") {
      populateMeadowLayer(closeStep, "close", null, closeSplitZ, rng(448219));
      added = flushBatches(closeBatchNames);
    } else if (sliceId === "close-south") {
      populateMeadowLayer(closeStep, "close", closeSplitZ + closeStep, 72, rng(448223));
      added = flushBatches(closeBatchNames);
    } else if (sliceId === "close-lake") {
      populateMeadowLayer(closeStep, "close", 72 + closeStep, null, rng(448227));
      added = flushBatches(closeBatchNames);
    } else if (sliceId === "close-lake-north") {
      populateMeadowLayer(closeStep, "close", 72 + closeStep, 94, rng(448227));
      added = flushBatches(closeBatchNames);
    } else if (sliceId === "close-lake-south") {
      populateMeadowLayer(closeStep, "close", 94 + closeStep, null, rng(448229));
      added = flushBatches(closeBatchNames);
    }
    lastCullX = undefined;
    return added;
  }

  function updateMeadowTiles(meshes, distance, x, z) {
    for (const mesh of meshes) {
      const { center, radius } = mesh.boundingSphere;
      const dx = center.x - x, dz = center.z - z;
      mesh.visible = dx * dx + dz * dz < (distance + radius) ** 2;
      if (mesh.visible) {
        meadowCompactors.get(mesh)(x, z);
        mesh.visible = mesh.count > 0;
      }
    }
  }

  const seasonalMaterials = [...new Set([needles, groveMaterial, hardwood, closeGrassMat,
    midGrassMat, farGrassMat, woodland, groundLeaf, grassPaint].filter(Boolean))];
  const seasonalBases = seasonalMaterials.map(material => material.color.clone());
  const seasonTint = new T.Color();
  return {
    canopyCover,
    mountMeadow,
    updateView(camera) {
      for (const compactor of viewCompactors) compactor.update(camera);
    },
    getReflectionSkipMeshes() {
      return [...detailMeshes, ...closeMeadowMeshes, ...midMeadowMeshes, ...farMeadowMeshes];
    },
    setSeason(season) {
      seasonTint.set({ spring: 0xf1ffe5, summer: 0xffffff, autumn: 0xffbf72, winter: 0xe1e9f4 }[season]);
      seasonalMaterials.forEach((material, i) => material.color.copy(seasonalBases[i]).multiply(seasonTint));
    },
    setMsaa(enabled) {
      if (useMsaa === enabled) return;
      useMsaa = enabled;
      for (const material of foliageMaterials) {
        material.alphaToCoverage = enabled;
        material.alphaTest = enabled ? 0.35 : 0.43;
        material.needsUpdate = true;
      }
    },
    setQuality(mode) {
      qualityMul = mobile
        ? (mode === "performance" ? 0.64 : mode === "balanced" ? 0.75 : 0.85)
        : (mode === "performance" ? 0.68 : mode === "balanced" ? 0.85 : 1.0);
    },
    update(t, cameraPosition, speed = 0, wind = 1) {
      const still = reduceMotion.matches;
      const dt = Math.max(0, Math.min(.1, t - previousTime));
      previousTime = t;
      time.value = still ? 0 : t;
      windStrength.value = still ? 1 : wind;
      genshinPlayerPos.value.copy(cameraPosition);
      if (!still && speed > .08) {
        footfall.value.x = cameraPosition.x;
        footfall.value.y = cameraPosition.z;
      }
      const pressure = still ? 0 : clamp(speed * .11, 0, .44);
      footfall.value.z = still ? 0 : T.MathUtils.damp(footfall.value.z, pressure, speed > .08 ? 10 : 4, dt);
      const { x, z } = cameraPosition;
      if (x === lastCullX && z === lastCullZ && qualityMul === lastCullQuality) return;
      lastCullX = x;
      lastCullZ = z;
      lastCullQuality = qualityMul;
      const dDist = detailDistance * qualityMul;
      const mobileMeadowScale = qualityMul >= 0.85 ? 1 : qualityMul >= 0.75 ? 0.8 : 0.65;
      const cDist = closeMeadowDistance * (mobile ? mobileMeadowScale : qualityMul);
      const mDist = midMeadowDistance * (mobile ? mobileMeadowScale : qualityMul);
      const fDist = farMeadowDistance * (qualityMul === 1 ? 1 : 0.78 + qualityMul * 0.22);
      for (const mesh of detailMeshes) {
        const { center, radius } = mesh.boundingSphere;
        const dx = center.x - cameraPosition.x, dz = center.z - cameraPosition.z;
        mesh.visible = dx * dx + dz * dz < (dDist + radius) ** 2;
      }
      updateMeadowTiles(closeMeadowMeshes, cDist, x, z);
      updateMeadowTiles(midMeadowMeshes, mDist, x, z);
      updateMeadowTiles(farMeadowMeshes, fDist, x, z);
    },
  };
}

function flutedLimbGeometry(T, mobile) {
  const geo = new T.CylinderGeometry(0.68, 1, 1, mobile ? 8 : 10, mobile ? 1 : 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue;
    const buttress = y < -0.22 ? 1 + 0.24 * Math.pow((-0.22 - y) / 0.28, 1.4) : 1.0;
    const flute = 1 + 0.085 * Math.sin(angle * 5.0 + y * 2.4) + 0.045 * Math.cos(angle * 3.0 - y * 3.1);
    pos.setXYZ(i, x * buttress * flute, y, z * buttress * flute);
  }
  geo.computeVertexNormals();
  return geo;
}

function shrubWoodGeometry(T, random) {
  const parts = [];
  const up = new T.Vector3(0, 1, 0);
  const dir = new T.Vector3();
  const mat = new T.Matrix4();
  const quat = new T.Quaternion();
  const scale = new T.Vector3();
  const pos = new T.Vector3();
  for (let i = 0; i < 7; i++) {
    const a = i * goldenAngle + (random() - 0.5) * 0.4;
    const tilt = 0.24 + random() * 0.42;
    const len = 0.40 + random() * 0.34;
    const r = 0.022 + random() * 0.014;
    const g = new T.CylinderGeometry(0.32, 1.0, 1, 5);
    dir.set(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).normalize();
    pos.copy(dir).multiplyScalar(len * 0.5);
    quat.setFromUnitVectors(up, dir);
    scale.set(r, len, r);
    mat.compose(pos, quat, scale);
    g.applyMatrix4(mat);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

function sorrelGeometry(T, random, flowering) {
  const positions = [], colors = [], indices = [];
  const shade = new T.Color("#445934"), leaf = new T.Color("#93a75f");
  const rib = new T.Color("#b6b474"), petal = new T.Color("#e5dfc8");
  const flowerHeart = new T.Color("#bea668");
  function point(x, y, z, color, light = 1) {
    positions.push(x, y, z);
    colors.push(color.r * light, color.g * light, color.b * light);
    return positions.length / 3 - 1;
  }
  for (let i = 0; i < 6; i++) {
    const angle = i * goldenAngle, dx = Math.cos(angle), dz = Math.sin(angle);
    const height = .13 + random() * .22, reach = .12 + random() * .28;
    const x = dx * reach, z = dz * reach;
    const stem = point(dx * .045, -.018, dz * .045, shade);
    point(x * .54 - dz * .008, height * .74, z * .54 + dx * .008, leaf, .63);
    point(x * .54 + dz * .008, height * .74, z * .54 - dx * .008, leaf, .70);
    point(x, height, z, rib, .68);
    indices.push(stem, stem + 1, stem + 2, stem + 1, stem + 3, stem + 2);
    for (let leaflet = 0; leaflet < 3; leaflet++) {
      const direction = angle + leaflet * turn / 3;
      const ux = Math.cos(direction), uz = Math.sin(direction);
      const length = .086 + random() * .084, width = .051 + random() * .037;
      const lift = (random() - .45) * .067;
      const front = point(x, height, z, shade);
      // The point faces the stem. The two curved lobes face outward.
      for (const [u, v, rise, tint] of [
        [.50, -.92, -.020, leaf], [.89, -.83, -.015, leaf], [1.04, -.42, 0, leaf],
        [.79, 0, .001, rib], [1.04, .42, -.002, leaf], [.89, .84, -.026, leaf], [.50, .91, -.022, leaf],
      ]) {
        point(x + ux * length * u - uz * width * v, height + lift * u + rise,
          z + uz * length * u + ux * width * v, tint, .81 + u * .19);
      }
      const mid = point(x + ux * length * .47, height + .016 + lift * .45, z + uz * length * .47, rib, .85);
      for (let j = 0; j < 8; j++) indices.push(mid, front + j, front + (j + 1) % 8);
    }
    if (!flowering || i % 2 !== 0) continue;
    const flowerY = height + .14 + random() * .12;
    const flowerX = x * .77, flowerZ = z * .77;
    const center = point(flowerX, flowerY, flowerZ, flowerHeart);
    const stalk = point(flowerX - .009, height * .43, flowerZ, shade);
    point(flowerX + .009, height * .43, flowerZ, leaf);
    indices.push(stalk, center, stalk + 1);
    for (let lobe = 0; lobe < 5; lobe++) {
      const a = angle + lobe * turn / 5, ux = Math.cos(a), uz = Math.sin(a);
      const tip = point(flowerX + ux * .046, flowerY + .019, flowerZ + uz * .046, petal);
      point(flowerX + ux * .031 - uz * .016, flowerY + .013, flowerZ + uz * .031 + ux * .016, petal, .91);
      point(flowerX + ux * .031 + uz * .016, flowerY + .017, flowerZ + uz * .031 - ux * .016, petal, .83);
      indices.push(center, tip, tip + 1, center, tip + 2, tip);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function wildflowerGeometry(T, random) {
  const positions = [], colors = [], indices = [];
  const shadow = new T.Color("#58714e"), leaf = new T.Color("#93a37c");
  const throat = new T.Color("#877c9d"), rim = new T.Color("#dbcde0");
  const pollen = new T.Color("#ddb06d");
  function point(x, y, z, tint) {
    positions.push(x, y, z);
    colors.push(tint.r, tint.g, tint.b);
    return positions.length / 3 - 1;
  }
  for (let stem = 0; stem < 5; stem++) {
    const facing = goldenAngle * stem, dx = Math.cos(facing), dz = Math.sin(facing);
    const height = stem === 0 ? .45 : .21 + random() * .23;
    const reach = stem === 0 ? 0 : .10 + random() * .16;
    const x = dx * reach, z = dz * reach;
    const base = point(-dz * .008, 0, dx * .008, shadow);
    point(dz * .008, 0, -dx * .008, shadow);
    const joint = point(x * .6 - dz * .005, height * .62, z * .6 + dx * .005, leaf);
    point(x * .6 + dz * .005, height * .62, z * .6 - dx * .005, leaf);
    const neck = point(x, height - .02, z, leaf);
    indices.push(base, base + 1, joint, base + 1, joint + 1, joint, joint, joint + 1, neck);
    for (const side of [-1, 1]) {
      const root = point(x * .49, height * .52, z * .49, shadow);
      point(x * .71 + side * dz * .052, height * .61, z * .71 - side * dx * .052, leaf);
      point(x * .68 + side * dz * .15, height * .67, z * .68 - side * dx * .15, leaf);
      point(x * .31 + side * dz * .054, height * .57, z * .31 - side * dx * .054, shadow);
      indices.push(root, root + 1, root + 2, root, root + 2, root + 3);
    }
    const flower = point(x, height, z, pollen);
    const radius = .027 + random() * .027;
    for (let petal = 0; petal < 5; petal++) {
      const angle = facing + petal * turn / 5;
      const ux = Math.cos(angle), uz = Math.sin(angle);
      const lobe = point(x + ux * radius * .43 - uz * radius * .35, height + .005,
        z + uz * radius * .43 + ux * radius * .35, throat);
      point(x + ux * radius * .91 - uz * radius * .24, height + .014,
        z + uz * radius * .91 + ux * radius * .24, rim);
      point(x + ux * radius * .94 + uz * radius * .26, height + .011,
        z + uz * radius * .94 - ux * radius * .26, rim);
      point(x + ux * radius * .40 + uz * radius * .31, height + .002,
        z + uz * radius * .40 - ux * radius * .31, throat);
      indices.push(flower, lobe + 1, lobe, flower, lobe + 2, lobe + 1, flower, lobe + 3, lobe + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function leafDrift(T, mobile) {
  const leaves = [fallenLeaf(T).rotateY(.72)];
  leaves.push(fallenLeaf(T, true).scale(.84, .65, .66).rotateY(-.61).translate(.56, -.04, .25));
  if (!mobile) leaves.push(fallenLeaf(T).scale(.64, .69, .78).rotateY(2.26).translate(-.49, -.06, .68));
  const cluster = mergeGeometries(leaves);
  leaves.forEach((leaf) => leaf.dispose());
  return cluster;
}

function fallenLeaf(T, lobed = false) {
  const positions = [], colors = [], indices = [];
  for (let row = 0; row <= 6; row++) {
    const t = row / 6, outline = lobed && row % 2 === 0 ? .70 : 1;
    const width = .23 * Math.sin(t * Math.PI) ** .76 * outline;
    const curl = Math.cos(t * Math.PI * 1.4) * .062 + t ** 4 * .12;
    for (const side of [-1, 0, 1]) {
      const value = side === 0 ? .89 : .44 + .24 * Math.sin(t * Math.PI);
      positions.push(t - .52, curl + (side ? width * (.15 + side * .18) : .035), side * width);
      colors.push(value, value * .84, value * .57);
    }
    if (row) for (let side = 0; side < 2; side++) {
      const a = (row - 1) * 3 + side;
      indices.push(a, a + 3, a + 4, a, a + 4, a + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A fork of flowering twigs has volume from above, below and in the reflection.
// The whole shape is instanced, including the stems, calyxes and folded petals.
function floweringSprig(T, random, mobile) {
  const positions = [], colors = [], indices = [];
  const stem = new T.Color("#695b49"), barkTip = new T.Color("#9e876a");
  const throat = new T.Color("#ba7494"), rim = new T.Color("#ffedeb");
  const pollen = new T.Color("#edbc80"), leaf = new T.Color("#70825c");
  function vertex(x, y, z, color) {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    return positions.length / 3 - 1;
  }
  function twig(a, b, thickness) {
    const root = positions.length / 3;
    for (const [point, radius, color] of [[a, thickness, stem], [b, thickness * 0.57, barkTip]]) {
      for (let i = 0; i < 3; i++) {
        const angle = turn * i / 3;
        vertex(point.x, point.y + Math.cos(angle) * radius, point.z + Math.sin(angle) * radius, color);
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = root + i, b = root + (i + 1) % 3;
      indices.push(a, b, a + 3, b, b + 3, a + 3);
    }
  }
  function bloom(center, radius, facing) {
    const disk = vertex(center.x, center.y, center.z, pollen);
    const lift = 0.28 + random() * 0.71;
    const axis = new T.Vector3(Math.cos(facing), 0, Math.sin(facing));
    const slope = new T.Vector3(-axis.z * lift, Math.sqrt(1 - lift * lift), axis.x * lift);
    const normal = new T.Vector3().crossVectors(slope, axis).normalize();
    const start = random() * turn;
    function petalPoint(angle, distance, depth, paint) {
      return vertex(center.x + radius * (axis.x * Math.cos(angle) * distance + slope.x * Math.sin(angle) * distance + normal.x * depth),
        center.y + radius * (slope.y * Math.sin(angle) * distance + normal.y * depth),
        center.z + radius * (axis.z * Math.cos(angle) * distance + slope.z * Math.sin(angle) * distance + normal.z * depth), paint);
    }
    for (let i = 0; i < 5; i++) {
      const a = start + i * turn / 5;
      const left = petalPoint(a - 0.57, 0.69, 0.23, throat);
      const tipL = petalPoint(a - 0.29, 0.99, 0.49, rim);
      const tipR = petalPoint(a + 0.27, 0.96, 0.40, rim);
      const right = petalPoint(a + 0.55, 0.66, 0.12, throat);
      if (mobile) indices.push(disk, tipL, tipR);
      else indices.push(disk, left, tipL, disk, tipL, tipR, disk, tipR, right);
    }
  }
  const root = new T.Vector3(0, 0, 0), mid = new T.Vector3(0.50, 0.14, -0.04);
  const end = new T.Vector3(1.18, 0.06, 0.12);
  twig(root, mid, 0.025);
  twig(mid, end, 0.018);
  for (let fork = 0; fork < 6; fork++) {
    const t = (fork + 1) / 7, side = fork % 2 === 0 ? 1 : -1;
    const attach = t < 0.5 ? root.clone().lerp(mid, t * 2) : mid.clone().lerp(end, (t - 0.5) * 2);
    const tip = attach.clone().add(new T.Vector3(0.23 + random() * 0.1,
      0.03 + random() * 0.18, side * (0.17 + random() * 0.13)));
    twig(attach, tip, 0.010);
    const a = vertex(tip.x, tip.y, tip.z, stem);
    const b = vertex(tip.x + 0.05, tip.y + 0.016, tip.z + side * 0.06, leaf);
    const c = vertex(tip.x + 0.17, tip.y - 0.04, tip.z + side * 0.07, leaf);
    indices.push(a, b, c);
    for (let floret = 0; floret < (mobile ? 3 : 4); floret++) {
      const center = attach.clone().lerp(tip, 0.33 + floret * 0.22);
      center.z += (floret % 2 ? -1 : 1) * 0.034;
      bloom(center, 0.066 + random() * 0.046, fork * 0.91 + floret * 1.64);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function windingLimb(T, path, radii, steps, sides, phase) {
  const centers = path.getSpacedPoints(steps);
  const frames = path.computeFrenetFrames(steps, false);
  const positions = [], uv = [], indices = [];
  const pathLength = path.getLength();
  for (let row = 0; row <= steps; row++) {
    const t = row / steps;
    const marker = t * (radii.length - 1);
    const before = Math.min(radii.length - 2, Math.floor(marker));
    const r = radii[before] + (radii[before + 1] - radii[before]) * (marker - before);
    const center = centers[row], n = frames.normals[row], b = frames.binormals[row];
    for (let edge = 0; edge <= sides; edge++) {
      const theta = edge * turn / sides;
      const uneven = 1 + 0.15 * Math.sin(theta * 3 + t * 4.3 + phase)
        + 0.063 * Math.cos(theta * 5 - t * 9.3 + phase);
      const px = -Math.cos(theta) * r * uneven;
      const py = Math.sin(theta) * r * uneven;
      positions.push(center.x + n.x * px + b.x * py, center.y + n.y * px + b.y * py, center.z + n.z * px + b.z * py);
      uv.push(edge * 1.6 / sides, t * pathLength * 0.49);
      if (row === 0 || edge === 0) continue;
      const a = (row - 1) * (sides + 1) + edge - 1;
      const f = row * (sides + 1) + edge - 1;
      indices.push(a, f, a + 1, f, f + 1, a + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function brackenGeometry(T, random, fronds = 8, joints = 12) {
  const positions = [], colors = [], indices = [];
  const shade = new T.Color(0x57754a);
  const highlight = new T.Color(0x9fa46d);
  const ribTint = new T.Color(0xa5a170);
  const tint = new T.Color();
  function vertex(x, y, z, color, brightness = 1) {
    positions.push(x, y, z);
    colors.push(color.r * brightness, color.g * brightness, color.b * brightness);
    return positions.length / 3 - 1;
  }
  for (let frond = 0; frond < fronds; frond++) {
    const yaw = frond * goldenAngle + random() * 0.49;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const reach = 0.59 + random() * 0.48;
    const height = 0.43 + random() * 0.48;
    const lay = 0.14 + random() * 0.26;
    const arch = (t) => Math.sin(t * Math.PI * 0.71) * height - t * t * lay;
    let a = -1, b = -1;
    for (let i = 0; i <= joints; i++) {
      const t = i / joints, y = arch(t);
      const x = dx * t * reach, z = dz * t * reach;
      const width = 0.014 * (1 - t * 0.83);
      const c = vertex(x - dz * width, y, z + dx * width, ribTint, 0.69 + t * 0.25);
      const d = vertex(x + dz * width, y, z - dx * width, ribTint, 0.71 + t * 0.25);
      if (i > 0) indices.push(a, c, b, b, c, d);
      a = c;
      b = d;
      if (i < 2 || i === joints) continue;
      const leafReach = (0.17 + random() * 0.11) * Math.sin(Math.PI * (t * 0.91 + 0.06));
      const advance = reach * (0.085 + 0.035 * random());
      for (const side of [-1, 1]) {
        tint.copy(shade).lerp(highlight, t * 0.32 + random() * 0.38);
        const root = vertex(x, y, z, shade);
        const shoulder = vertex(x + dx * advance * 0.58 + side * dz * leafReach * 0.66,
          y + 0.022, z + dz * advance * 0.58 - side * dx * leafReach * 0.66, tint);
        const middle = vertex(x + dx * advance * 1.13 + side * dz * leafReach * 0.35,
          y + 0.034, z + dz * advance * 1.13 - side * dx * leafReach * 0.35, highlight);
        const bottom = vertex(x + dx * advance * 1.36 + side * dz * leafReach * 0.62,
          y + 0.007, z + dz * advance * 1.36 - side * dx * leafReach * 0.62, tint);
        const tip = vertex(x + dx * advance * 1.64 + side * dz * leafReach,
          y - leafReach * 0.15, z + dz * advance * 1.64 - side * dx * leafReach, tint, 0.86);
        indices.push(root, shoulder, middle, root, middle, bottom, shoulder, tip, middle, middle, tip, bottom);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function pineCrownAtlas(T, random) {
  const canvas = document.createElement("canvas");
  const tileWidth = 132, tileHeight = 230;
  canvas.width = 256 * 3;
  canvas.height = 448;
  const ctx = canvas.getContext("2d");
  for (let variant = 0; variant < 3; variant++) {
    ctx.save();
    ctx.translate(variant * 256, 0);
    ctx.scale(256 / tileWidth, 448 / tileHeight);
    ctx.beginPath();
    ctx.rect(0, 0, tileWidth, tileHeight);
    ctx.clip();
    const center = (fraction) => 64 + Math.sin(fraction * 4.4 + variant * 1.8) * (3 + variant);
    const shoulder = 49 + random() * 13;
    const ridge = ctx.createLinearGradient(17, 0, 113, 0);
    ridge.addColorStop(0, "#9b9b9b");
    ridge.addColorStop(0.38, "#858585");
    ridge.addColorStop(0.65, "#727272");
    ridge.addColorStop(1, "#8a8a8a");
    for (let arm = 0; arm < 29; arm++) {
      const fraction = (arm + 1) / 30;
      const y = 13 + fraction * 192;
      const trunk = center(fraction);
      const reach = shoulder * Math.pow(fraction, 0.64) * (1 - 0.22 * Math.pow(fraction, 7));
      const thickness = 6 + 13 * fraction;
      for (const side of [-1, 1]) {
        const radius = reach * (0.68 + random() * 0.44);
        const nock = y + (random() - 0.5) * 13 * fraction;
        const tip = nock + thickness * (0.19 + random() * 0.60);
        ctx.fillStyle = ridge;
        ctx.beginPath();
        ctx.moveTo(trunk - 4 * side, nock + thickness * 0.70);
        ctx.quadraticCurveTo(trunk + side * radius * 0.2, nock - thickness * 0.26,
          trunk + side * radius * 0.57, nock + thickness * 0.09);
        ctx.quadraticCurveTo(trunk + side * radius * 0.80, nock + thickness * 0.10,
          trunk + side * radius, tip);
        for (let tooth = 0; tooth < 6; tooth++) {
          const step = 1 - (tooth + 1) / 7;
          const px = trunk + side * radius * step;
          const py = nock + thickness * (0.65 + random() * 0.46);
          ctx.lineTo(px + side * 3.3, py - 3.5);
          ctx.lineTo(px, py + 3 + random() * 3);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = "#969696";
    ctx.beginPath();
    ctx.moveTo(center(0) - 7, 45);
    ctx.quadraticCurveTo(center(0) - 1, 27, center(0) + 1, 8 + variant * 3);
    ctx.quadraticCurveTo(center(0) + 4, 24, center(0) + 9, 47);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = "source-atop";
    for (let dab = 0; dab < 420; dab++) {
      const x = 11 + random() * 110, y = 14 + random() * 200;
      const tint = dab % 5 === 0 ? "206,206,206" : dab % 3 ? "92,92,92" : "163,163,163";
      ctx.fillStyle = "rgba(" + tint + "," + (0.09 + random() * 0.16) + ")";
      ctx.beginPath();
      ctx.ellipse(x, y, 1.2 + random() * 5.8, 0.8 + random() * 2.6,
        (random() - 0.5) * 0.88, 0, turn);
      ctx.fill();
    }
    ctx.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
function meadowGeometry(T, random, woodland = false, mobile = false) {
  const positions = [], colors = [], indices = [];
  const base = new T.Color(woodland ? 0x566146 : 0x775f42);
  const middle = new T.Color(woodland ? 0xa6b56f : 0xb9a975);
  const tip = new T.Color(woodland ? 0xc1c58b : 0xf4cc8b);
  const seed = new T.Color(woodland ? 0xcaba89 : 0xddae72);
  function vertex(x, y, z, tint) {
    positions.push(x, y, z);
    colors.push(tint.r, tint.g, tint.b);
    return positions.length / 3 - 1;
  }
  const segments = mobile ? 2 : 3;
  for (let i = 0; i < (mobile ? 5 : woodland ? 7 : 8); i++) {
    const theta = i * goldenAngle + random() * 0.39;
    const dx = Math.cos(theta), dz = Math.sin(theta);
    const height = 0.34 + random() * 0.58;
    const spread = 0.17 + random() * 0.34;
    const width = woodland ? .006 + random() * .010 : .011 + random() * .013;
    const stripe = [];
    for (let section = 0; section <= segments; section++) {
      const t = section / segments;
      const x = dx * (0.035 + spread * t * t) + t * t * 0.16;
      const z = dz * (0.035 + spread * t * t);
      const w = width * (0.78 + 0.37 * Math.sin(t * Math.PI) - 0.73 * t);
      const tint = section === 0 ? base : section < segments ? middle : tip;
      const rise = height * t * (woodland ? 1 - t * t * .21 : 1);
      stripe.push(vertex(x - dz * w, rise, z + dx * w, tint),
        vertex(x + dz * w, rise, z - dx * w, tint));
      if (section > 0) {
        const j = section * 2;
        indices.push(stripe[j - 2], stripe[j - 1], stripe[j], stripe[j - 1], stripe[j + 1], stripe[j]);
      }
    }
    if (woodland ? i % 5 !== 0 : i % 3 !== 0) continue;
    const gx = dx * (spread + 0.035) + 0.16, gz = dz * (spread + 0.035);
    const top = woodland ? height * .79 : height, scale = woodland ? .62 : 1;
    const stalk = vertex(gx, top - .025 * scale, gz - .005 * scale, middle);
    const head = vertex(gx + .071 * scale, top + .14 * scale, gz, tip);
    const stalkSide = vertex(gx, top - .025 * scale, gz + .005 * scale, middle);
    indices.push(stalk, head, stalkSide);
    for (let grain = 0; grain < 4; grain++) {
      const t = grain / 4, side = grain % 2 ? 1 : -1;
      const gx0 = gx + .071 * t * scale, gy = top + .13 * t * scale;
      const root = vertex(gx0, gy, gz, seed);
      const shoulder = vertex(gx0 + (.014 * dx + .017 * side * dz) * scale, gy + .011 * scale,
        gz + (.014 * dz - .017 * side * dx) * scale, seed);
      const end = vertex(gx0 + (.019 * dx + .023 * side * dz) * scale, gy + .045 * scale,
        gz + (.019 * dz - .023 * side * dx) * scale, tip);
      const ridge = vertex(gx0 + .014 * scale, gy + .025 * scale, gz, seed);
      indices.push(root, shoulder, ridge, ridge, shoulder, end);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function fineGrassGeometry(T, random, bladeCount, tier, mobile = false) {
  const positions = [], normals = [], colors = [], indices = [];
  const rootColor = new T.Color("#4e7242");
  const midColor = new T.Color("#70a352");
  const tipColor = new T.Color(mobile ? "#92ac61" : "#a8d26e");
  const warmTip = new T.Color(mobile ? "#aab871" : "#c6de7e");
  const tint = new T.Color();
  function addVertex(x, y, z, nx, ny, nz, col) {
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    colors.push(col.r, col.g, col.b);
    return positions.length / 3 - 1;
  }
  // One bend and a tapered tip keep mobile blades curved with three triangles.
  const segs = mobile || tier === "far" ? 2 : 3;
  const maxR = tier === "close" ? 0.42 : tier === "mid" ? 0.58 : 0.78;
  for (let i = 0; i < bladeCount; i++) {
    const rDist = Math.sqrt((i + 0.3) / bladeCount) * maxR;
    const placeAngle = i * goldenAngle + (random() - 0.5) * 0.45;
    const bx = Math.cos(placeAngle) * rDist;
    const bz = Math.sin(placeAngle) * rDist;
    const yaw = placeAngle + (random() - 0.5) * 2.4;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const hTier = i % 3;
    const height = tier === "far"
      ? (0.30 + random() * 0.28)
      : hTier === 0 ? (0.20 + random() * 0.14)
      : hTier === 1 ? (0.32 + random() * 0.18)
      : (0.44 + random() * 0.22);
    const lean = height * (0.48 + random() * 0.52);
    const baseW = (mobile ? 1.17 : 1) * (tier === "close"
      ? (0.019 + random() * 0.013)
      : tier === "mid" ? (0.024 + random() * 0.014)
      : (0.032 + random() * 0.016));
    const shadeVar = 0.88 + random() * 0.24;
    const warmMix = random() * 0.42;
    const ring = [];
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const w = baseW * (1 - t * 0.62);
      const reach = lean * t * t;
      const rise = height * t * (1 - t * 0.22);
      const cx = bx + dx * reach;
      const cz = bz + dz * reach;
      tint.copy(rootColor).lerp(midColor, Math.min(1, t * 1.55)).multiplyScalar(shadeVar);
      const nx = dx * 0.20, ny = 0.96, nz = dz * 0.20;
      ring.push(
        addVertex(cx - dz * w, rise, cz + dx * w, nx, ny, nz, tint),
        addVertex(cx + dz * w, rise, cz - dx * w, nx, ny, nz, tint),
      );
      if (s > 0) {
        const j = s * 2;
        indices.push(ring[j - 2], ring[j - 1], ring[j], ring[j - 1], ring[j + 1], ring[j]);
      }
    }
    const tipCol = tipColor.clone().lerp(warmTip, warmMix).multiplyScalar(shadeVar);
    const tipIdx = addVertex(bx + dx * lean, height * 0.88, bz + dz * lean, dx * 0.24, 0.95, dz * 0.24, tipCol);
    const last = (segs - 1) * 2;
    indices.push(ring[last], ring[last + 1], tipIdx);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

function meadowDaisiesGeometry(T, random, flowerCount) {
  const positions = [], normals = [], colors = [], indices = [];
  const stemBase = new T.Color("#2f5f34");
  const stemTop = new T.Color("#528e48");
  const petalBase = new T.Color("#e8f0e6");
  const petalTip = new T.Color("#ffffff");
  const pollenCol = new T.Color("#f3cf60");
  function v(x, y, z, col) {
    positions.push(x, y, z);
    normals.push(0, 1, 0);
    colors.push(col.r, col.g, col.b);
    return positions.length / 3 - 1;
  }
  for (let f = 0; f < flowerCount; f++) {
    const a = f * goldenAngle + random() * 0.8;
    const dist = 0.06 + random() * 0.34;
    const bx = Math.cos(a) * dist, bz = Math.sin(a) * dist;
    const h = 0.24 + random() * 0.24;
    const leanX = Math.cos(a) * 0.045, leanZ = Math.sin(a) * 0.045;
    const tx = bx + leanX, tz = bz + leanZ;
    // 2-segment curved slender stem
    const mx = bx + leanX * 0.35, mz = bz + leanZ * 0.35, mh = h * 0.55;
    const s0 = v(bx - 0.0035, 0, bz, stemBase);
    const s1 = v(bx + 0.0035, 0, bz, stemBase);
    const m0 = v(mx - 0.0025, mh, mz, stemTop);
    const m1 = v(mx + 0.0025, mh, mz, stemTop);
    const tip = v(tx, h, tz, stemTop);
    indices.push(s0, s1, m0, s1, m1, m0, m0, m1, tip);

    // 6-petal cupped wildflower blossom
    const center = v(tx, h + 0.008, tz, pollenCol);
    const r = 0.022 + random() * 0.016;
    const tiltX = (random() - 0.5) * 0.28;
    const tiltZ = (random() - 0.5) * 0.28;
    for (let p = 0; p < 6; p++) {
      const pa = a + p * turn / 6;
      const ux = Math.cos(pa), uz = Math.sin(pa);
      const cup = 0.006;
      const pL = v(tx + (ux * 0.45 - uz * 0.26) * r, h + 0.007 + cup * 0.5 + ux * tiltX * r, tz + (uz * 0.45 + ux * 0.26) * r, petalBase);
      const pT = v(tx + ux * r, h + 0.007 + cup + ux * tiltX * r + uz * tiltZ * r, tz + uz * r, petalTip);
      const pR = v(tx + (ux * 0.45 + uz * 0.26) * r, h + 0.007 + cup * 0.5 + uz * tiltZ * r, tz + (uz * 0.45 - ux * 0.26) * r, petalBase);
      indices.push(center, pL, pT, center, pT, pR);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
import * as LakeThree from "three";
import { bankDistance as lakeBankDistance, corridorClearance, ground as lakeGround, moonLakeZ, riverHalfWidth as lakeWidth, riverX as lakeRiver, rng as lakeRandom, worldEdge } from "./terrain.js";

export function addLakeGrove(parent, mobile, tracked) {
  const T = LakeThree, random = lakeRandom(80493), dummy = new T.Object3D();
  const trunk = new T.CylinderGeometry(.23, .39, 5, 6);
  const crown = new T.IcosahedronGeometry(1, 1);
  const bloom = new T.CylinderGeometry(.17, .04, .12, 5);
  const bark = new T.MeshLambertMaterial({ color: 0x70604b });
  const foliage = new T.MeshLambertMaterial({ color: 0xabbc85, flatShading: true });
  const flowers = new T.MeshLambertMaterial({ color: 0xffdfac });
  const banks = [];
  for (const resource of [trunk,crown,bloom,bark,foliage,flowers]) tracked.add(resource);
  function instances(geometry, material, positions, shadow) {
    const mesh = new T.InstancedMesh(geometry, material, positions.length);
    const tint = new T.Color();
    positions.forEach(([x,y,z,sx,sy,sz,turn,hue], index) => {
      dummy.position.set(x,y,z);
      dummy.rotation.y = turn;
      dummy.scale.set(sx,sy,sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, tint.setHSL(hue,.2,.47 + random()*.23));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return mesh;
  }
  for (const side of [-1,1]) {
    const stems = [], crowns = [], flowersAt = [];
    for (let index=0; index<(mobile ? 20 : 33); index++) {
      const z = moonLakeZ - 23 + random() * (worldEdge.south - moonLakeZ + 16);
      const x = lakeRiver(z) + side * (lakeWidth(z) + 7 + 14*random());
      if (corridorClearance(x,z,2) || corridorArtClearance(x, z, 2)) continue;
      const y = lakeGround(x,z), size = .63 + random()*.49, willow = index%3 !== 0;
      stems.push([x,y+2.2*size,z,size,size,size,random()*6,.11]);
      for (let branch=0; branch<5; branch++) {
        const angle = branch*2.4 + random()*.53, reach = willow ? 1.85 : .58;
        const spread = (willow ? 1.64 : 1.2)*size;
        crowns.push([x+Math.cos(angle)*reach*size,y+(willow ? 3.95+random()*1.5 : 3.6+branch*.47)*size,
          z+Math.sin(angle)*reach*size,spread,(willow ? 1.78 : 1.27)*size,spread,angle,willow ? .24 : .12]);
      }
    }
    for (let index=0; index<(mobile ? 145 : 320); index++) {
      const z = moonLakeZ-22+random()*(worldEdge.south-moonLakeZ+14);
      const x = lakeRiver(z) + side*(lakeWidth(z)+3+random()*14);
      if (corridorClearance(x,z,.15) || corridorArtClearance(x, z, .3) || lakeBankDistance(x,z)<2.6) continue;
      const y = lakeGround(x,z), height = .35 + random()*.41;
      flowersAt.push([x,y+height*.5,z,.09,height*.20,.09,0,.27],
        [x,y+height,z,.29,.39,.29,random()*6,index%5 ? .13 : .86]);
    }
    banks.push([
      instances(trunk,bark,stems,true),
      instances(crown,foliage,crowns,true),
      instances(bloom,flowers,flowersAt,false),
    ]);
  }
  let batches;
  return {
    setBatchEnabled(enabled) {
      if (enabled && !batches) {
        batches = banks[0].flatMap((west, index) => {
          const east = banks[1][index];
          if (!west.instanceColor || !east.instanceColor || west.layers.mask !== east.layers.mask) return [];
          const batch = new T.InstancedMesh(west.geometry, west.material, west.count + east.count);
          batch.name = "Moon Lake two-bank static batch";
          batch.instanceMatrix.array.set(west.instanceMatrix.array);
          batch.instanceMatrix.array.set(east.instanceMatrix.array, west.count * 16);
          const colors = new Float32Array(batch.count * 3);
          colors.set(west.instanceColor.array);
          colors.set(east.instanceColor.array, west.count * 3);
          batch.instanceColor = new T.InstancedBufferAttribute(colors, 3);
          batch.layers.mask = west.layers.mask;
          batch.castShadow = west.castShadow;
          batch.receiveShadow = west.receiveShadow;
          batch.computeBoundingSphere();
          tracked.add(batch);
          parent.add(batch);
          return [{ west, east, batch }];
        });
      }
      for (const { west, east, batch } of batches ?? []) {
        west.visible = east.visible = !enabled;
        batch.visible = enabled;
      }
      return enabled ? batches.length : 0;
    },
  };
}
