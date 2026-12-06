/**
 * source/secret-realm-vfx.js (v4 Master Art Edition)
 * Adds:
 * - Cavern Starry Zenith & Bioluminescent Rock Strata Backdrop Shader
 * - 300 Drifting Bioluminescent Spore Motes Shader
 * - Multi-Layer Volumetric Tidal Surge Wave + 180 Spray Particles + Floor Rush Streaks
 * - Water Curtain, God Rays, Lantern Dissolve, Wind Ribbon, 3D Sonar Scan & Mirror Lake Caustics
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

/** NEW VFX: Multi-Layered Cavern Backdrop Dome (Rock Strata + Bioluminescent Veins + Starry Skylight) */
export function createCavernBackdropMaterial() {
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uClimax: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec3 vDir;
      varying vec3 vWorld;
      uniform float uTime;
      uniform float uClimax;
      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, -0.2, 1.0);
        float angle = atan(d.z, d.x);

        // Stratified cavern rock texture & glowing turquoise mineral veins
        float strata = vfxNoise(vec2(angle * 4.5, elev * 14.0));
        float fine = vfxNoise(vec2(angle * 16.0, elev * 28.0));
        float vein = pow(smoothstep(0.68, 0.92, vfxNoise(vec2(angle * 7.0, elev * 5.0 - 0.5))), 2.5);

        vec3 rockDark = vec3(0.04, 0.11, 0.16);
        vec3 rockMid  = vec3(0.09, 0.21, 0.29);
        vec3 mistHoriz = vec3(0.08, 0.26, 0.36);
        vec3 rockCol = mix(rockDark, rockMid, strata * 0.7 + fine * 0.3);
        rockCol += vec3(0.14, 0.72, 0.88) * vein * (0.35 + 0.25 * sin(uTime * 1.4 + angle * 3.0));

        // Atmospheric horizon mist blend
        float horizFade = exp(-max(0.0, elev) * 4.5);
        vec3 col = mix(rockCol, mistHoriz, horizFade * 0.72);

        // Starry Skylight Crater at zenith (d.y > 0.76)
        float craterEdge = smoothstep(0.74 - uClimax * 0.08, 0.84 - uClimax * 0.06, elev + (strata - 0.5) * 0.08);
        vec3 skyNight = mix(vec3(0.05, 0.16, 0.28), vec3(0.28, 0.48, 0.62), uClimax);
        float starCell = vfxHash(floor(d.xz * 120.0));
        float stars = step(0.992, starCell) * (0.6 + 0.4 * sin(uTime * 3.0 + starCell * 90.0));
        float aurora = smoothstep(0.4, 0.9, vfxNoise(d.xz * 4.5 + vec2(uTime * 0.08, -uTime * 0.05))) * 0.35;
        vec3 zenithCol = skyNight + vec3(0.25, 0.85, 0.95) * aurora + vec3(1.0, 0.96, 0.85) * stars;

        col = mix(col, zenithCol, craterEdge);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** NEW VFX: 300 Drifting Bioluminescent Cavern Spore Motes */
export function createCavernSporesMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aPhase;
      varying float vTwinkle;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.65 + aPhase * 6.28) * 1.2;
        p.x += cos(uTime * 0.45 + aPhase * 9.0) * 0.8;
        vTwinkle = 0.45 + 0.55 * sin(uTime * 2.4 + aPhase * 18.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(22.0 / -mv.z, 2.0, 7.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vTwinkle;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, r);
        gl_FragColor = vec4(vec3(0.45, 1.35, 1.65) * glow, glow * vTwinkle * 0.85);
      }
    `,
  });
}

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
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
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
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uTime; uniform vec3 uTint; uniform vec3 uFoamColor;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 9.0, vUv.y * 5.0 + uTime * 2.1));
        float n2 = vfxNoise(vec2(vUv.x * 18.0 + 3.1, vUv.y * 10.0 + uTime * 3.8));
        float streaks = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 col = mix(uTint, uFoamColor * 1.35, clamp(streaks * 0.65 + fresnel * 0.7, 0.0, 1.0));
        gl_FragColor = vec4(col, (0.34 + streaks * 0.38 + fresnel * 0.25) * edgeFade);
      }
    `,
  });
}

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
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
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
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uTime; uniform vec3 uColor; uniform float uIntensity; uniform float uSpeed;
      void main() {
        float softEdge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.8);
        float endFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float dust = vfxNoise(vec2(vUv.x * 7.0, vUv.y * 4.5 - uTime * uSpeed));
        float mote = smoothstep(0.55, 0.92, dust) * 0.35 + 0.65;
        gl_FragColor = vec4(uColor * uIntensity, softEdge * endFade * mote * 0.36);
      }
    `,
  });
}

export function applyLanternDissolveShader(material, sharedUniforms = null) {
  const uniforms = sharedUniforms ?? {
    uRevealAlpha: { value: 0.0 },
    uBlinkWarn: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  material.transparent = true;
  material.customProgramCacheKey = () => "secret-realm-lantern-dissolve-v4";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRevealAlpha = uniforms.uRevealAlpha;
    shader.uniforms.uBlinkWarn = uniforms.uBlinkWarn;
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDissolveWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvDissolveWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HASH_NOISE_GLSL}\nvarying vec3 vDissolveWorld;\nuniform float uRevealAlpha;\nuniform float uBlinkWarn;\nuniform float uTime;`)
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
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime; uniform float uDarkReveal; uniform float uWindStrength; uniform vec3 uColor;
      void main() {
        float flow = sin((vUv.x * 10.0 - uTime * (2.5 + uWindStrength * 5.0)) * 3.14159) * 0.5 + 0.5;
        float core = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        gl_FragColor = vec4(uColor * 1.4, core * ends * (0.25 + flow * 0.75) * uDarkReveal * (0.35 + uWindStrength * 0.65));
      }
    `,
  });
}

export function createSonarPulseMaterial(color = 0x38d9f5) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { uProgress: { value: 0 }, uColor: { value: new T.Color(color) } },
    vertexShader: `
      varying vec3 vNormalW; varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uProgress; uniform vec3 uColor;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 3.2);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
        gl_FragColor = vec4(uColor * 1.9, rim * fade * 0.9);
      }
    `,
  });
}

export function applySonarScanShader(material, sharedSonarUniforms) {
  material.customProgramCacheKey = () => "secret-realm-sonar-scan-v4";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSonarOrigin = sharedSonarUniforms.uSonarOrigin;
    shader.uniforms.uSonarRadius = sharedSonarUniforms.uSonarRadius;
    shader.uniforms.uSonarStrength = sharedSonarUniforms.uSonarStrength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSonarWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvSonarWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSonarWorld;\nuniform vec3 uSonarOrigin;\nuniform float uSonarRadius;\nuniform float uSonarStrength;")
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

export function createTidalSurgeEnsemble() {
  const group = new T.Group();
  const waveMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: `
      varying vec2 vUv; uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float crest = smoothstep(0.35, 1.0, uv.y);
        pos.z += crest * 2.2 + sin(uv.x * 16.0 + uTime * 11.0) * 0.35 * crest;
        pos.y += cos(uv.x * 10.0 - uTime * 8.0) * 0.22;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec2 vUv; uniform float uTime; uniform float uOpacity;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 14.0, vUv.y * 9.0 - uTime * 6.5));
        float n2 = vfxNoise(vec2(vUv.x * 26.0, vUv.y * 16.0 - uTime * 9.5));
        float foam = smoothstep(0.38, 0.85, vUv.y + (n1 * 0.6 + n2 * 0.4) * 0.42);
        gl_FragColor = vec4(mix(vec3(0.06, 0.36, 0.52), vec3(0.95, 1.15, 1.35), foam), (0.72 + foam * 0.26) * uOpacity);
      }
    `,
  });

  [0, 1.8, 3.6].forEach((offsetX, idx) => {
    const sheet = new T.Mesh(new T.PlaneGeometry(16.5, 5.4 - idx * 0.5, 28, 16), waveMat);
    sheet.rotation.y = -Math.PI / 2;
    sheet.position.set(offsetX, 2.3 - idx * 0.2, 0);
    group.add(sheet);
  });

  const sprayCount = 180;
  const sprayPos = new Float32Array(sprayCount * 3);
  for (let i = 0; i < sprayCount; i++) {
    sprayPos[i * 3] = (Math.random() - 0.3) * 4.5;
    sprayPos[i * 3 + 1] = 0.4 + Math.random() * 4.8;
    sprayPos[i * 3 + 2] = (Math.random() - 0.5) * 15.5;
  }
  const sprayGeo = new T.BufferGeometry();
  sprayGeo.setAttribute("position", new T.BufferAttribute(sprayPos, 3));
  const sprayMat = new T.PointsMaterial({
    color: 0xdff8ff, size: 0.34, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false,
  });
  const sprayPoints = new T.Points(sprayGeo, sprayMat);
  group.add(sprayPoints);

  const floorRushMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      ${HASH_NOISE_GLSL}
      varying vec2 vUv; uniform float uTime; uniform float uIntensity;
      void main() {
        float streak = vfxNoise(vec2(vUv.x * 10.0 + uTime * 7.5, vUv.y * 24.0));
        float lines = smoothstep(0.55, 0.92, streak);
        float edge = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(vec3(0.45, 1.25, 1.55), lines * edge * uIntensity * 0.75);
      }
    `,
  });
  const floorRushMesh = new T.Mesh(new T.PlaneGeometry(30, 14), floorRushMat);
  floorRushMesh.rotation.x = -Math.PI / 2;
  floorRushMesh.position.set(34, -3.92, 0);

  return {
    waveGroup: group,
    floorRushMesh,
    update(clock, phase, warning01, waveProgress, waterY = -4.0) {
      waveMat.uniforms.uTime.value = clock;
      floorRushMat.uniforms.uTime.value = clock;
      // Keep directional East-channel current streaks always visible on the water/floor surface
      floorRushMesh.position.y = Math.max(-3.92, waterY + 0.08);
      floorRushMat.uniforms.uIntensity.value = phase === "surge"
        ? 1.15
        : phase === "warning"
          ? 0.55 + warning01 * 0.55
          : 0.42;
      floorRushMesh.visible = true;
      const isSurge = phase === "surge";
      group.visible = isSurge;
      if (isSurge) {
        group.position.set(49 - waveProgress * 30, Math.max(-4.0, waterY - 0.3), 0);
        const fade = Math.sin(waveProgress * Math.PI);
        waveMat.uniforms.uOpacity.value = Math.min(1, fade * 1.15);
        sprayMat.opacity = fade * 0.95;
        sprayPoints.position.y = Math.sin(clock * 14) * 0.25;
      }
    },
  };
}

export function createEnergyConduitMaterial(color = 0x38d9f5) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFill: { value: 0 }, uColor: { value: new T.Color(color) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uFill; uniform vec3 uColor;
      void main() {
        if (vUv.x > uFill) discard;
        float pulse = sin(vUv.x * 18.0 - uTime * 6.5) * 0.35 + 0.65;
        float headGlow = smoothstep(uFill - 0.12, uFill, vUv.x) * 1.4;
        gl_FragColor = vec4(uColor * (1.2 + pulse * 0.6 + headGlow), 0.85);
      }
    `,
  });
}

export function createAbyssLakeMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSurgeIntensity: { value: 0 }, uClimaxGlow: { value: 0 } },
    vertexShader: `
      varying vec3 vWorldPos; varying vec3 vViewDir;
      uniform float uTime; uniform float uSurgeIntensity;
      void main() {
        vec3 pos = position;
        float amp = 0.04 + uSurgeIntensity * 0.22;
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
      varying vec3 vWorldPos; varying vec3 vViewDir;
      uniform float uTime; uniform float uSurgeIntensity; uniform float uClimaxGlow;
      void main() {
        vec2 p = vWorldPos.xz * 0.22;
        float c1 = vfxNoise(p + vec2(uTime * 0.24, -uTime * 0.18));
        float c2 = vfxNoise(p * 1.9 - vec2(uTime * 0.31, uTime * 0.26));
        float caustic = pow(smoothstep(0.42, 0.88, c1 * 0.55 + c2 * 0.45), 2.4);
        float r = length(vWorldPos.xz);
        float towerRing = exp(-abs(r - 5.4) * 1.4) * (0.45 + 0.55 * sin(uTime * 2.0));
        float fresnel = pow(1.0 - clamp(vViewDir.y, 0.0, 1.0), 3.0);
        vec3 baseCol = mix(vec3(0.03, 0.12, 0.19), vec3(0.08, 0.30, 0.42), fresnel);
        vec3 causticCol = vec3(0.28, 0.95, 1.2) * (caustic * 0.65 + towerRing * 0.9);
        vec3 climaxCol = vec3(1.0, 0.92, 0.72) * exp(-r * 0.09) * uClimaxGlow * 0.9;
        vec3 surgeFoam = vec3(0.75, 0.95, 1.05) * smoothstep(0.62, 0.92, c2) * uSurgeIntensity * 0.5;
        gl_FragColor = vec4(baseCol + causticCol + climaxCol + surgeFoam, 0.88);
      }
    `,
  });
}

export function createClimaxDropletsMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
    vertexShader: `
      attribute vec3 aSeed; varying float vAlpha;
      uniform float uTime; uniform float uIntensity;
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
    fragmentShader: `varying float vAlpha; void main() { gl_FragColor = vec4(vec3(0.65, 1.65, 2.05), vAlpha * 0.9); }`,
  });
}
