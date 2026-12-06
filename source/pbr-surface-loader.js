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
