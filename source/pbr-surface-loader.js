/**
 * source/pbr-surface-loader.js
 * Loads 1K WebP real photogrammetry PBR sets (Albedo + Normal + packed ORM)
 * and injects Stochastic Anti-Tiling + Dual-Scale Micro-Detail Normals so scanned
 * terrain, rock, bark, and wood surfaces look photorealistic at 0.5m close-up AND 80m vista.
 */

import * as T from "three";

const texLoader = new T.TextureLoader();

function configureTex(tex, { srgb = false, repeat = 1, anisotropy = 8 } = {}) {
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.channel = 0;
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Load a real 1K WebP PBR texture trio (albedo, normal, orm) for a surface key.
 * Returns null gracefully if files have not been fetched yet.
 */
export async function loadPhotogrammetryPbrSet(basePath, { repeat = 1, anisotropy = 8 } = {}) {
  try {
    const [albedo, normal, orm] = await Promise.all([
      texLoader.loadAsync(`${basePath}/albedo.webp`),
      texLoader.loadAsync(`${basePath}/normal.webp`),
      texLoader.loadAsync(`${basePath}/orm.webp`),
    ]);
    configureTex(albedo, { srgb: true, repeat, anisotropy });
    configureTex(normal, { srgb: false, repeat, anisotropy });
    configureTex(orm, { srgb: false, repeat, anisotropy });
    return { map: albedo, normalMap: normal, aoMap: orm, roughnessMap: orm };
  } catch {
    return null;
  }
}

// Map each projection in metres, including the normal and ORM samples. This
// keeps texture scale consistent on rotated and non-uniformly scaled instances.
export function applyWorldRockPbr(material, set, wetness, { scale = 0.72, mobile = false } = {}) {
  Object.assign(material, set);
  material.bumpMap = null;
  material.roughness = 1;
  material.aoMapIntensity = 0.86;
  material.customProgramCacheKey = () => "valley-world-rock-pbr-" + mobile;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRockScale = { value: scale };
    shader.uniforms.uRockWetness = wetness;
    const varyings = "varying vec3 vRockWorld;\nvarying vec3 vRockNormal;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
      vec4 rockPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        rockPosition = instanceMatrix * rockPosition;
      #endif
      vRockWorld = (modelMatrix * rockPosition).xyz;
      vRockNormal = inverseTransformDirection(transformedNormal, viewMatrix);`
    );
    shader.fragmentShader = (varyings + "uniform float uRockScale, uRockWetness;\n" + shader.fragmentShader)
      .replace("#include <normalmap_pars_fragment>", `#include <normalmap_pars_fragment>
        ${mobile ? `
        void rockProjection(vec2 uv, float w, inout vec3 stone, inout vec2 orm, out vec2 slope) {
          // Gradients are evaluated before the branch so mip selection stays continuous at axis transitions.
          vec2 dx = dFdx(uv), dy = dFdy(uv);
          slope = vec2(0.0);
          if (w <= 0.0) return;
          stone += textureGrad(map, uv, dx, dy).rgb * w;
          orm += textureGrad(aoMap, uv, dx, dy).rg * w;
          slope = (textureGrad(normalMap, uv, dx, dy).xy * 2.0 - 1.0) * w;
        }` : ""}
      `)
      .replace("#include <map_fragment>", `
        vec3 rockWorldNormal = normalize(vRockNormal);
        vec3 weights = abs(rockWorldNormal);
        weights *= weights;
        weights *= weights;
        ${mobile ? "weights = max(weights - 0.055, 0.0);" : ""}
        weights /= dot(weights, vec3(1.0));
        vec3 p = vRockWorld * uRockScale;
        vec2 yz = p.zy + vec2(0.16, 0.39), xz = p.xz, xy = p.xy + vec2(0.71, 0.32);
        ${mobile ? `
        vec3 stone = vec3(0.0);
        vec2 orm = vec2(0.0), dx, dy, dz;
        rockProjection(yz, weights.x, stone, orm, dx);
        rockProjection(xz, weights.y, stone, orm, dy);
        rockProjection(xy, weights.z, stone, orm, dz);
        vec3 rockDetail = vec3(0.0, dx.y, dx.x) + vec3(dy.x, 0.0, dy.y) + vec3(dz, 0.0);` : `
        vec3 stone = texture2D(map, yz).rgb * weights.x
          + texture2D(map, xz).rgb * weights.y + texture2D(map, xy).rgb * weights.z;
        vec2 orm = texture2D(aoMap, yz).rg * weights.x
          + texture2D(aoMap, xz).rg * weights.y + texture2D(aoMap, xy).rg * weights.z;
        vec2 dx = texture2D(normalMap, yz).xy * 2.0 - 1.0;
        vec2 dy = texture2D(normalMap, xz).xy * 2.0 - 1.0;
        vec2 dz = texture2D(normalMap, xy).xy * 2.0 - 1.0;
        vec3 rockDetail = weights.x * vec3(0.0, dx.y, dx.x)
          + weights.y * vec3(dy.x, 0.0, dy.y) + weights.z * vec3(dz, 0.0);`}
        float fissure = mix(0.52, 1.05, smoothstep(0.15, 0.94, orm.x));
        diffuseColor.rgb *= stone * fissure * mix(vec3(1.0), vec3(0.66, 0.73, 0.76), uRockWetness);
      `)
      .replace("#include <roughnessmap_fragment>", `
        float roughnessFactor = mix(clamp(orm.y, 0.52, 0.99), 0.45, uRockWetness * 0.65);
      `)
      .replace("#include <normal_fragment_maps>", `
        rockDetail -= rockWorldNormal * dot(rockWorldNormal, rockDetail);
        float relief = mix(1.15, 0.65, uRockWetness) * (1.0 - smoothstep(22.0, 66.0, length(vViewPosition)));
        normal = transformDirection(rockWorldNormal + rockDetail * relief, viewMatrix) * faceDirection;
      `)
      .replace("#include <aomap_fragment>", T.ShaderChunk.aomap_fragment.replace("texture2D( aoMap, vAoMapUv ).r", "orm.x"));
  };
  material.needsUpdate = true;
}

// Source rocks can carry separate vertices at cap/UV seams and per-face colours.
// Smooth across matching positions while keeping the source triangle topology.
export function smoothRockVertexNormals(geometry, smoothColors = false) {
  const { position, normal, color } = geometry.attributes;
  const groups = new Map();
  const keys = new Array(position.count);
  const vec = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    vec.fromBufferAttribute(position, i).multiplyScalar(100000).round();
    const key = `${vec.x},${vec.y},${vec.z}`;
    const group = groups.get(key) ?? { normal: new T.Vector3(), color: new T.Vector3(), count: 0 };
    group.normal.add(vec.fromBufferAttribute(normal, i));
    if (smoothColors) group.color.add(vec.fromBufferAttribute(color, i));
    group.count++;
    groups.set(key, group);
    keys[i] = group;
  }
  for (const group of groups.values()) {
    group.normal.normalize();
    group.color.divideScalar(group.count);
  }
  for (let i = 0; i < keys.length; i++) {
    const group = keys[i];
    normal.setXYZ(i, group.normal.x, group.normal.y, group.normal.z);
    if (smoothColors) color.setXYZ(i, group.color.x, group.color.y, group.color.z);
  }
  normal.needsUpdate = true;
  if (smoothColors) color.needsUpdate = true;
  return geometry;
}

/**
 * Inject Stochastic Anti-Tiling & High-Frequency Close-Up Micro-Detail into any MeshStandardMaterial.
 * Breaks up periodic UV tiling across large terrain/cliff surfaces and adds crisp micro-relief within 3m.
 */
export function applyAntiTilingMicroDetail(material, { microScale = 5.5, microStrength = 0.28 } = {}) {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.() || "std";
  material.customProgramCacheKey = () => `${prevKey}-antitile-micro-v7`;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uMicroScale = { value: microScale };
    shader.uniforms.uMicroStrength = { value: microStrength };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMicroWorld;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 microWorldPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          microWorldPos = instanceMatrix * microWorldPos;
        #endif
        vMicroWorld = (modelMatrix * microWorldPos).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      varying vec3 vMicroWorld;
      uniform float uMicroScale;
      uniform float uMicroStrength;
      vec2 antiTileHash(vec2 p) {
        return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
      }`,
    );

    if (shader.fragmentShader.includes("#include <map_fragment>")) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
          // 2-tap stochastic rotated UV blend breaks visible grid repetition on large surfaces
          vec2 cell = floor(vMapUv * 0.5);
          vec2 rnd = antiTileHash(cell);
          float ang = rnd.x * 6.28318;
          mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 uvA = vMapUv;
          vec2 uvB = rot * (vMapUv - cell * 2.0) + rnd * 1.7;
          vec4 sA = texture2D(map, uvA);
          vec4 sB = texture2D(map, uvB);
          float blendW = smoothstep(0.25, 0.75, sin(vMicroWorld.x * 0.19) * cos(vMicroWorld.z * 0.19) * 0.5 + 0.5);
          vec4 sampledDiffuseColor = mix(sA, sB, blendW * 0.45);

          // High-frequency close-up micro-contrast (fades beyond 10m to prevent aliasing)
          float camDist = distance(cameraPosition, vMicroWorld);
          float closeFade = 1.0 - smoothstep(2.5, 11.0, camDist);
          float microGrain = fract(sin(dot(floor(vMicroWorld.xz * uMicroScale * 18.0), vec2(12.9898, 78.233))) * 43758.5453);
          sampledDiffuseColor.rgb *= mix(1.0, 0.88 + microGrain * 0.24, closeFade * uMicroStrength);
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `{
          float camDist = distance(cameraPosition, vMicroWorld);
          float closeFade = 1.0 - smoothstep(2.5, 11.0, camDist);
          float microGrain = fract(sin(dot(floor(vMicroWorld.xz * uMicroScale * 18.0), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= mix(1.0, 0.88 + microGrain * 0.24, closeFade * uMicroStrength);
        }
        #include <roughnessmap_fragment>`,
      );
    }
  };
  return material;
}
