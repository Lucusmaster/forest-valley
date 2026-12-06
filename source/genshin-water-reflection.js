/**
 * genshin-water-reflection.js
 *
 * Genshin Impact-inspired Zero-Double-Render Water Reflection & Procedural Rain Ripple system
 * for Forest Valley (Three.js 0.180+).
 *
 * Why this solves the Rainy + Lake Pavilion iGPU white-screen WITHOUT cutting visual quality:
 * 1. Eliminates Three.js planar `Reflector` full-scene re-rendering (which doubled all draw calls,
 *    vertices, and transparent rain overdraw every frame at the Lake Pavilion).
 * 2. Uses an `AmortizedEnvProbe` (1 cubemap face per frame over 6 frames, only re-baked when
 *    sun/weather/region shifts significantly — 0 steady-state scene re-renders!).
 * 3. Combines Screen-Space Mirrored Reflection (reusing the already-rendered main color buffer
 *    at 0 extra draw calls) with Fresnel Cubemap fallback so reflections of the pavilion,
 *    lanterns, trees, and sky stay crisp and complete at every camera angle.
 * 4. Renders hundreds of expanding concentric raindrop ripples across the entire lake directly
 *    in the fragment shader (3-layer procedural ring hash) — 0 splash meshes, 0 extra draw calls,
 *    0 alpha-blend overdraw, and far richer rainy-lake visuals than 84 splash quads.
 */

import * as THREE from 'three';

/**
 * Pure state-machine controller for amortized 6-face cubemap baking.
 * Separated from WebGL so it can be unit-tested in Node.js.
 */
export class AmortizedProbeScheduler {
  constructor({
    angleThresholdRad = 0.015,
    weatherThreshold = 0.04,
    distanceThreshold = 18.0,
    minBakeIntervalMs = 250,
  } = {}) {
    this.angleThresholdRad = angleThresholdRad;
    this.weatherThreshold = weatherThreshold;
    this.distanceThreshold = distanceThreshold;
    this.minBakeIntervalMs = minBakeIntervalMs;

    this._pendingFace = -1; // -1 = idle, 0..5 = face index being rendered this frame
    this._lastSunAngle = Number.NaN;
    this._lastRain = Number.NaN;
    this._lastPos = { x: Number.NaN, y: Number.NaN, z: Number.NaN };
    this._lastBakeStartMs = -Infinity;
    this.totalFacesRendered = 0;
  }

  /**
   * Call once per frame. Returns face index (0..5) to render this frame, or -1 if no bake needed.
   */
  step({ sunAngleRad = 0, rainIntensity = 0, camX = 0, camY = 0, camZ = 0, nowMs = 0 }) {
    // If a 6-face amortized bake is already in progress, advance 1 face per frame
    if (this._pendingFace >= 0) {
      const face = this._pendingFace;
      this._pendingFace = face < 5 ? face + 1 : -1;
      this.totalFacesRendered += 1;
      return face;
    }

    // Check if enough time has elapsed before checking dirty triggers
    if (nowMs - this._lastBakeStartMs < this.minBakeIntervalMs && Number.isFinite(this._lastSunAngle)) {
      return -1;
    }

    const sunDirty =
      !Number.isFinite(this._lastSunAngle) ||
      Math.abs(sunAngleRad - this._lastSunAngle) >= this.angleThresholdRad;
    const rainDirty =
      !Number.isFinite(this._lastRain) ||
      Math.abs(rainIntensity - this._lastRain) >= this.weatherThreshold;
    const dx = camX - this._lastPos.x;
    const dy = camY - this._lastPos.y;
    const dz = camZ - this._lastPos.z;
    const distDirty =
      !Number.isFinite(this._lastPos.x) ||
      dx * dx + dy * dy + dz * dz >= this.distanceThreshold * this.distanceThreshold;

    if (sunDirty || rainDirty || distDirty) {
      this._lastSunAngle = sunAngleRad;
      this._lastRain = rainIntensity;
      this._lastPos.x = camX;
      this._lastPos.y = camY;
      this._lastPos.z = camZ;
      this._lastBakeStartMs = nowMs;
      this._pendingFace = 1; // Face 0 returned now, faces 1..5 over next 5 frames
      this.totalFacesRendered += 1;
      return 0;
    }

    return -1;
  }

  forceRebake() {
    this._lastSunAngle = Number.NaN;
    this._pendingFace = -1;
  }
}

/**
 * Genshin-style Hybrid Water Material (SSR + Cubemap Fallback + 3-Layer Procedural Rain Ripples).
 */
export function createGenshinWaterMaterial({
  sceneColorTexture = null,
  envCubeTexture = null,
  deepColor = 0x103542,
  shallowColor = 0x2c6e78,
  foamColor = 0xdbeff2,
  sunDirection = new THREE.Vector3(0.45, 0.72, 0.52).normalize(),
  sunColor = 0xfff3dc,
} = {}) {
  return new THREE.ShaderMaterial({
    transparent: false, // Opaque water = Early-Z friendly, zero alpha-blend ROP stall!
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uRainIntensity: { value: 0 },
      uSceneColor: { value: sceneColorTexture },
      uHasSceneColor: { value: sceneColorTexture ? 1.0 : 0.0 },
      uEnvMap: { value: envCubeTexture },
      uHasEnvMap: { value: envCubeTexture ? 1.0 : 0.0 },
      uDeepColor: { value: new THREE.Color(deepColor) },
      uShallowColor: { value: new THREE.Color(shallowColor) },
      uFoamColor: { value: new THREE.Color(foamColor) },
      uSunDir: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new THREE.Color(sunColor) },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uWaterLevel: { value: 0.04 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec4 vClipPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vClipPos = projectionMatrix * viewMatrix * wp;
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform float uTime;
      uniform float uRainIntensity;
      uniform sampler2D uSceneColor;
      uniform float uHasSceneColor;
      uniform samplerCube uEnvMap;
      uniform float uHasEnvMap;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec2 uResolution;
      uniform float uWaterLevel;

      varying vec3 vWorldPos;
      varying vec4 vClipPos;
      varying vec2 vUv;

      // Fast 2D hash (zero trig overhead)
      vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      // 1 layer of expanding concentric raindrop ripples (returns normal xy perturbation + ring highlight)
      vec3 rainRippleLayer(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        vec2 rnd = hash22(cell);
        float phase = fract(t + rnd.x);
        vec2 center = 0.2 + 0.6 * rnd;
        vec2 d = f - center;
        float dist = length(d);

        // Expanding ring radius
        float radius = phase * 0.48;
        float width = 0.045;
        float ring = smoothstep(radius - width, radius, dist) - smoothstep(radius, radius + width, dist);
        float fade = (1.0 - phase) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
        float wave = sin((dist - radius) * 42.0) * ring * fade;

        vec2 dir = dist > 0.0001 ? d / dist : vec2(0.0);
        return vec3(dir * wave, ring * fade);
      }

      // Multi-octave gentle wind ripples (analytical normal, no normal-map texture fetch needed)
      vec2 windWaveNormal(vec2 wp, float t) {
        float w1 = sin(wp.x * 1.15 + t * 1.35 + cos(wp.y * 0.85 - t * 0.9));
        float w2 = cos(wp.y * 1.55 - t * 1.15 + sin(wp.x * 1.05 + t * 0.7));
        float w3 = sin((wp.x + wp.y) * 2.4 + t * 2.1) * 0.45;
        return vec2(w1 + w3, w2 - w3) * 0.032;
      }

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float distToCam = length(cameraPosition - vWorldPos);

        // 1. Base wind normal + 3-layer procedural rain ripples (distance-faded to prevent aliasing)
        vec2 nXY = windWaveNormal(vWorldPos.xz, uTime);
        float rippleHighlight = 0.0;

        if (uRainIntensity > 0.01 && distToCam < 65.0) {
          float distFade = 1.0 - smoothstep(18.0, 62.0, distToCam);
          float rWeight = uRainIntensity * distFade;
          vec3 r1 = rainRippleLayer(vWorldPos.xz * 1.35, uTime * 1.25);
          vec3 r2 = rainRippleLayer(vWorldPos.xz * 2.15 + vec2(17.3, 9.1), uTime * 1.45 + 0.37);
          vec3 r3 = rainRippleLayer(vWorldPos.xz * 3.05 + vec2(-11.4, 23.7), uTime * 1.65 + 0.71);
          nXY += (r1.xy * 0.09 + r2.xy * 0.065 + r3.xy * 0.045) * rWeight;
          rippleHighlight = (r1.z + r2.z * 0.8 + r3.z * 0.55) * rWeight;
        }

        vec3 N = normalize(vec3(nXY.x, 1.0, nXY.y));

        // 2. Schlick Fresnel (F0 = 0.02 for pure water)
        float NoV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);

        // 3. Hybrid Reflection: Amortized Cubemap Fallback + Screen-Space Mirrored Buffer
        vec3 R = reflect(-V, N);
        R.y = abs(R.y); // Prevent dark underworld bleed on steep ripples

        vec3 envRefl = mix(uShallowColor * 1.25, vec3(0.62, 0.75, 0.86), clamp(R.y * 1.8, 0.0, 1.0));
        if (uHasEnvMap > 0.5) {
          envRefl = textureCube(uEnvMap, R).rgb;
        }

        vec3 reflColor = envRefl;
        if (uHasSceneColor > 0.5) {
          // Fast Genshin-style Screen-Space Mirrored Lookup (0 extra draw calls!)
          vec2 screenUV = (vClipPos.xy / max(vClipPos.w, 0.0001)) * 0.5 + 0.5;
          vec2 ssrUV = vec2(screenUV.x, 1.0 - screenUV.y) + N.xz * vec2(0.085, 0.14);
          // Smoothly fade near screen edges so reflections never clip harshly
          vec2 edgeFade2 = smoothstep(0.0, 0.12, ssrUV) * (1.0 - smoothstep(0.88, 1.0, ssrUV));
          float ssrWeight = clamp(edgeFade2.x * edgeFade2.y * (1.0 - smoothstep(0.65, 0.95, NoV)), 0.0, 0.85);
          vec3 ssrColor = texture2D(uSceneColor, clamp(ssrUV, 0.002, 0.998)).rgb;
          reflColor = mix(envRefl, ssrColor, ssrWeight);
        }

        // 4. Water body color (depth-inspired view-angle absorption) + Sun/Rain Specular
        vec3 waterBody = mix(uShallowColor, uDeepColor, clamp(NoV * 0.85 + 0.15, 0.0, 1.0));
        vec3 H = normalize(uSunDir + V);
        float roughness = mix(0.045, 0.16, uRainIntensity);
        float specPow = mix(220.0, 48.0, roughness);
        float spec = pow(max(dot(N, H), 0.0), specPow) * mix(1.35, 0.45, uRainIntensity);

        vec3 color = mix(waterBody, reflColor, clamp(fresnel * 0.92 + 0.08, 0.0, 0.96));
        color += uSunColor * spec;
        color += uFoamColor * rippleHighlight * 0.22;

        // Subtle atmospheric distance mist matching rainy valley ambiance
        float fogFactor = 1.0 - exp(-pow(distToCam * mix(0.0045, 0.0095, uRainIntensity), 1.45));
        vec3 fogTint = mix(vec3(0.66, 0.78, 0.86), vec3(0.42, 0.50, 0.57), uRainIntensity);
        color = mix(color, fogTint, clamp(fogFactor, 0.0, 0.85));

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Helper that owns a Three.js WebGLCubeRenderTarget and updates at most 1 face per frame
 * using `AmortizedProbeScheduler`, excluding rain/water layers to guarantee zero recursive stalls.
 */
export class AmortizedWaterReflectionRig {
  constructor(renderer, { cubeResolution = 128, excludedLayers = [6] } = {}) {
    this.renderer = renderer;
    this.scheduler = new AmortizedProbeScheduler();
    this.cubeTarget = new THREE.WebGLCubeRenderTarget(cubeResolution, {
      format: THREE.RGBAFormat,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.UnsignedByteType, // 1/2 VRAM & bandwidth vs HalfFloatType!
    });
    this.cubeCamera = new THREE.CubeCamera(0.5, 260, this.cubeTarget);
    // Only render world geometry into the probe (skip held lantern / weather particles)
    this.excludedLayers = excludedLayers;
  }

  get envTexture() {
    return this.cubeTarget.texture;
  }

  update(scene, camera, { sunAngleRad = 0, rainIntensity = 0, waterLevel = 0.04, nowMs = performance.now() } = {}) {
    const face = this.scheduler.step({
      sunAngleRad,
      rainIntensity,
      camX: camera.position.x,
      camY: camera.position.y,
      camZ: camera.position.z,
      nowMs,
    });
    if (face < 0) return false;

    // Position probe at lake center / mirrored camera X,Z just above water surface
    this.cubeCamera.position.set(camera.position.x, Math.max(waterLevel + 1.2, 1.4), camera.position.z);

    // Render ONLY the single scheduled cubemap face (1/6th cost, zero frame spike!)
    const prevAutoClear = this.renderer.autoClear;
    const prevTarget = this.renderer.getRenderTarget();
    const faceCamera = this.cubeCamera.children[face];
    if (faceCamera) {
      for (const layer of this.excludedLayers) faceCamera.layers.disable(layer);
      this.renderer.autoClear = true;
      this.renderer.setRenderTarget(this.cubeTarget, face);
      this.renderer.render(scene, faceCamera);
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.autoClear = prevAutoClear;
    }
    return true;
  }

  dispose() {
    this.cubeTarget.dispose();
  }
}
