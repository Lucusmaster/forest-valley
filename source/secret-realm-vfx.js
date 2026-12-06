/**
 * source/secret-realm-vfx.js (v2 Polished)
 * Eight lightweight, HDR-Bloom-ready custom shaders for the Secret Realm ("沉星镜渊"):
 * 1. Water Curtain (curved refractive waterfall + fresnel foam)
 * 2. Volumetric God Rays & Raycasted Light Beams
 * 3. Lantern Dissolve/Reveal Platform + Dark-Mode Wind Ribbons
 * 4. Handpan Acoustic Sonar Pulse Shell + World-Space Wall Sonar Contour Injection
 * 5. Underground Tidal Surge Wave Wall
 * 6. Climax Energy Conduit Flow
 * 7. Abyss Mirror Lake (caustics, cyan shoreline glow & surge ripple distortion)
 * 8. Reverse-Gravity Climax Droplets & Fireflies (InstancedMesh)
 */

import * as T from "three";

const HASH_NOISE_GLSL = `
float vfxHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vfxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(vfxHash(i + vec2(0.0, 0.0)), vfxHash(i + vec2(1.0, 0.0)), u.x),
    mix(vfxHash(i + vec2(0.0, 1.0)), vfxHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

/** VFX 1: Curved Water Curtain Shader */
export function createWaterCurtainMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new T.Color(0x52c8e8) },
      uFoamColor: { value: new T.Color(0xdaf6ff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.z += sin(uv.y * 12.0 - uTime * 5.2 + uv.x * 6.0) * 0.08;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uFoamColor;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 9.0, vUv.y * 5.0 + uTime * 2.1));
        float n2 = vfxNoise(vec2(vUv.x * 18.0 + 3.1, vUv.y * 10.0 + uTime * 3.8));
        float streaks = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 col = mix(uTint, uFoamColor * 1.35, clamp(streaks * 0.65 + fresnel * 0.7, 0.0, 1.0));
        float alpha = (0.34 + streaks * 0.38 + fresnel * 0.25) * edgeFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** VFX 2: Volumetric God Ray Cone / Reflected Light Beam Shader */
export function createGodRayMaterial({ color = 0xfff1cf, intensity = 1.35, speed = 0.35 } = {}) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new T.Color(color) },
      uIntensity: { value: intensity },
      uSpeed: { value: speed },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSpeed;
      void main() {
        float softEdge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.8);
        float endFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float dust = vfxNoise(vec2(vUv.x * 7.0, vUv.y * 4.5 - uTime * uSpeed));
        float mote = smoothstep(0.55, 0.92, dust) * 0.35 + 0.65;
        float alpha = softEdge * endFade * mote * 0.34;
        gl_FragColor = vec4(uColor * uIntensity, alpha);
      }
    `,
  });
}

/** VFX 3A: World-Space Lantern Dissolve & Cyan-Gold Edge Glow */
export function applyLanternDissolveShader(material, sharedUniforms = null) {
  const uniforms = sharedUniforms ?? {
    uRevealAlpha: { value: 0.0 },
    uBlinkWarn: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  material.transparent = true;
  material.customProgramCacheKey = () => "secret-realm-lantern-dissolve-v2";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRevealAlpha = uniforms.uRevealAlpha;
    shader.uniforms.uBlinkWarn = uniforms.uBlinkWarn;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDissolveWorld;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvDissolveWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        ${HASH_NOISE_GLSL}
        varying vec3 vDissolveWorld;
        uniform float uRevealAlpha;
        uniform float uBlinkWarn;
        uniform float uTime;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `float n = vfxNoise(vDissolveWorld.xz * 1.45 + vDissolveWorld.y * 0.6);
        float threshold = 1.0 - uRevealAlpha;
        if (n < threshold) discard;
        float edgeBand = 1.0 - smoothstep(threshold, threshold + 0.09, n);
        float warnPulse = 1.0 + uBlinkWarn * (0.45 + 0.55 * sin(uTime * 22.0));
        gl_FragColor.rgb += vec3(0.45, 1.85, 2.25) * edgeBand * warnPulse;
        #include <dithering_fragment>`,
      );
  };
  material.userData.dissolveUniforms = uniforms;
  return material;
}

/** VFX 3B: Dark-Mode Wind Ribbon Shader (visible only when lantern is OFF) */
export function createWindRibbonMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDarkReveal: { value: 0 },
      uWindStrength: { value: 0 },
      uColor: { value: new T.Color(0x52f2ff) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uDarkReveal;
      uniform float uWindStrength;
      uniform vec3 uColor;
      void main() {
        float flow = sin((vUv.x * 10.0 - uTime * (2.5 + uWindStrength * 5.0)) * 3.14159) * 0.5 + 0.5;
        float core = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float alpha = core * ends * (0.25 + flow * 0.75) * uDarkReveal * (0.35 + uWindStrength * 0.65);
        gl_FragColor = vec4(uColor * 1.4, alpha);
      }
    `,
  });
}

/** VFX 4A: Handpan Expanding Acoustic Sonar Pulse Shell */
export function createSonarPulseMaterial(color = 0x38d9f5) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new T.Color(color) },
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uProgress;
      uniform vec3 uColor;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 3.2);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
        gl_FragColor = vec4(uColor * 1.9, rim * fade * 0.9);
      }
    `,
  });
}

/**
 * VFX 4B: Inject World-Space 3D Sonar Contour Scan onto Cavern Rock/Architecture Materials.
 * When a handpan pulse sweeps past, walls and carved runes momentarily glow in crisp cyan.
 */
export function applySonarScanShader(material, sharedSonarUniforms) {
  material.customProgramCacheKey = () => "secret-realm-sonar-scan-v2";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSonarOrigin = sharedSonarUniforms.uSonarOrigin;
    shader.uniforms.uSonarRadius = sharedSonarUniforms.uSonarRadius;
    shader.uniforms.uSonarStrength = sharedSonarUniforms.uSonarStrength;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSonarWorld;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvSonarWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vSonarWorld;
        uniform vec3 uSonarOrigin;
        uniform float uSonarRadius;
        uniform float uSonarStrength;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `if (uSonarStrength > 0.005) {
          float dist = distance(vSonarWorld, uSonarOrigin);
          float band = 1.0 - smoothstep(0.0, 0.95, abs(dist - uSonarRadius));
          float grid = smoothstep(0.86, 0.98, abs(sin(vSonarWorld.y * 3.14159)));
          gl_FragColor.rgb += vec3(0.28, 1.45, 1.85) * band * (0.45 + grid * 0.85) * uSonarStrength;
        }
        #include <dithering_fragment>`,
      );
  };
  return material;
}

/** VFX 5: Underground Tidal Surge Rolling Wave Wall */
export function createTidalSurgeMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float crest = smoothstep(0.4, 1.0, uv.y);
        pos.z += crest * 1.15 + sin(uv.x * 14.0 + uTime * 8.0) * 0.22 * crest;
        pos.y += cos(uv.x * 9.0 - uTime * 6.0) * 0.14;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      void main() {
        float foamNoise = vfxNoise(vec2(vUv.x * 12.0, vUv.y * 8.0 - uTime * 4.5));
        float crestFoam = smoothstep(0.45, 0.92, vUv.y + foamNoise * 0.35);
        vec3 deep = vec3(0.04, 0.24, 0.34);
        vec3 foam = vec3(0.85, 0.97, 1.15);
        vec3 col = mix(deep, foam, crestFoam);
        float alpha = (0.62 + crestFoam * 0.32) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** VFX 6: Climax Energy Conduit Tube Flow */
export function createEnergyConduitMaterial(color = 0x38d9f5) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uFill: { value: 0 },
      uColor: { value: new T.Color(color) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uFill;
      uniform vec3 uColor;
      void main() {
        if (vUv.x > uFill) discard;
        float pulse = sin(vUv.x * 18.0 - uTime * 6.5) * 0.35 + 0.65;
        float headGlow = smoothstep(uFill - 0.12, uFill, vUv.x) * 1.4;
        gl_FragColor = vec4(uColor * (1.2 + pulse * 0.6 + headGlow), 0.85);
      }
    `,
  });
}

/** VFX 7: Abyss Mirror Lake with Animated Caustics, Starlight Shimmer & Surge Distortion */
export function createAbyssLakeMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSurgeIntensity: { value: 0 },
      uClimaxGlow: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uSurgeIntensity;
      void main() {
        vec3 pos = position;
        float amp = 0.04 + uSurgeIntensity * 0.18;
        float freq = 0.35 + uSurgeIntensity * 0.55;
        pos.y += sin(pos.x * freq + uTime * 2.2) * cos(pos.z * freq - uTime * 1.8) * amp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uSurgeIntensity;
      uniform float uClimaxGlow;
      void main() {
        vec2 p = vWorldPos.xz * 0.22;
        float c1 = vfxNoise(p + vec2(uTime * 0.24, -uTime * 0.18));
        float c2 = vfxNoise(p * 1.9 - vec2(uTime * 0.31, uTime * 0.26));
        float caustic = pow(smoothstep(0.42, 0.88, c1 * 0.55 + c2 * 0.45), 2.4);

        float r = length(vWorldPos.xz);
        float towerRing = exp(-abs(r - 5.2) * 1.4) * (0.45 + 0.55 * sin(uTime * 2.0));
        float fresnel = pow(1.0 - clamp(vViewDir.y, 0.0, 1.0), 3.0);

        vec3 baseCol = mix(vec3(0.02, 0.08, 0.13), vec3(0.06, 0.24, 0.34), fresnel);
        vec3 causticCol = vec3(0.26, 0.92, 1.15) * (caustic * 0.65 + towerRing * 0.9);
        vec3 climaxCol = vec3(1.0, 0.92, 0.72) * exp(-r * 0.09) * uClimaxGlow * 0.9;
        vec3 surgeFoam = vec3(0.75, 0.95, 1.05) * smoothstep(0.62, 0.92, c2) * uSurgeIntensity * 0.45;

        gl_FragColor = vec4(baseCol + causticCol + climaxCol + surgeFoam, 0.88);
      }
    `,
  });
}

/** VFX 8: Reverse-Gravity Climax Droplets & Fireflies */
export function createClimaxDropletsMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aSeed; // x: radius, y: phase, z: speed
      varying float vAlpha;
      uniform float uTime;
      uniform float uIntensity;
      void main() {
        float cycle = fract(aSeed.y + uTime * aSeed.z * 0.18);
        float angle = aSeed.y * 6.28318 + uTime * (0.5 + aSeed.z * 0.6);
        float y = -1.0 + cycle * 28.0;
        vec3 offset = vec3(cos(angle) * aSeed.x, y, sin(angle) * aSeed.x);
        vec3 pos = position * (0.65 + 0.5 * sin(uTime * 4.0 + aSeed.y * 12.0)) + offset;
        vAlpha = sin(cycle * 3.14159) * uIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(vec3(0.65, 1.65, 2.05), vAlpha * 0.9);
      }
    `,
  });
}
