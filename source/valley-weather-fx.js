import * as T from "three";
import { rng } from "./terrain.js";
import { createGenshinGpuRain } from "./genshin-gpu-rain.js";

// GPU-driven multi-layer natural weather phenomena:
// 1. World-anchored instanced rain streaks (near/mid depth layers, wind-slanted, lit by sky & lightning)
// 2. Distant drifting rain curtains (soft atmospheric sheets sweeping the valley)
// 3. Terrain-conforming ground rain splash crowns
// 4. Distant forked lightning bolt synced with thunder strikes
// 5. Poetic curved wind ribbons during windy / stormy weather
export function addValleyWeatherFX(scene, { mobile, atmosphereUniforms, tracked, calmMotion }) {
  const rand = rng(827431);
  const group = new T.Group();
  scene.add(group);

  const uRainStrength = atmosphereUniforms.uRainStrength;
  const uWindStrength = atmosphereUniforms.uWindStrength;
  const uFogColor = atmosphereUniforms.uFogColor;
  const uMistColor = atmosphereUniforms.uMistColor;
  const uSunTint = atmosphereUniforms.uSunTint;
  const uStarStrength = atmosphereUniforms.uStarStrength;
  const uLightningFlash = atmosphereUniforms.uLightningFlash;
  const uLightningDir = atmosphereUniforms.uLightningDir;

  const uTime = { value: 0 };
  const uCamPos = { value: new T.Vector3() };
  const uStrikeSeed = { value: 1.0 };

  function track(res) {
    tracked?.add(res);
    return res;
  }

  // --- 1. Single-Draw-Call GPU Rain Volume (replaces 680 streaks + 14 full-screen curtains + 84 CPU splashes) ---
  const rainCount = mobile ? 480 : 960;
  const gpuRain = createGenshinGpuRain({ count: rainCount });
  gpuRain.mesh.renderOrder = 7;
  gpuRain.mesh.visible = false;
  group.add(gpuRain.mesh);
  track(gpuRain);

  // --- 4. Distant Forked Lightning Bolt ---
  const boltGeo = track(new T.PlaneGeometry(1, 1));
  const boltMat = track(new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: {
      uLightningFlash,
      uStrikeSeed,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uLightningFlash;
      uniform float uStrikeSeed;
      varying vec2 vUv;

      float hash1(float n) {
        return fract(sin(n * 127.1 + uStrikeSeed * 311.7) * 43758.5453);
      }

      float boltPath(float y, float seedOffset) {
        float seg = floor(y * 14.0);
        float frac = fract(y * 14.0);
        float a = (hash1(seg + seedOffset) - 0.5) * 0.22;
        float b = (hash1(seg + 1.0 + seedOffset) - 0.5) * 0.22;
        float coarse = sin(y * 6.283 + uStrikeSeed * 4.3 + seedOffset) * 0.08;
        return 0.5 + coarse + mix(a, b, frac);
      }

      void main() {
        float peak = smoothstep(0.32, 0.88, uLightningFlash);
        if (peak < 0.01) discard;
        float xMain = boltPath(vUv.y, 0.0);
        float dMain = abs(vUv.x - xMain);
        float core = exp(-dMain * 140.0);
        float halo = exp(-dMain * 18.0) * 0.42;

        // Secondary fork branching off below mid-cloud
        float forkMask = smoothstep(0.72, 0.62, vUv.y) * smoothstep(0.10, 0.28, vUv.y);
        float forkX = xMain + (0.68 - vUv.y) * (hash1(9.0) > 0.5 ? 0.42 : -0.42) + (boltPath(vUv.y * 1.4, 31.0) - 0.5) * 0.45;
        float dFork = abs(vUv.x - forkX);
        float forkCore = exp(-dFork * 180.0) * 0.65 * forkMask;
        float forkHalo = exp(-dFork * 26.0) * 0.20 * forkMask;

        float vFade = smoothstep(0.02, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float intensity = (core + halo + forkCore + forkHalo) * vFade * peak;
        if (intensity < 0.005) discard;
        vec3 col = mix(vec3(0.56, 0.72, 1.0), vec3(0.96, 0.98, 1.0), clamp(core + forkCore, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.85, clamp(intensity, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const lightningBolt = new T.Mesh(boltGeo, boltMat);
  lightningBolt.scale.set(42, 95, 1);
  lightningBolt.frustumCulled = false;
  lightningBolt.renderOrder = 4;
  lightningBolt.visible = false;
  group.add(lightningBolt);

  // --- 5. Poetic Curved Wind Ribbons (清风流线) ---
  const ribbonCount = mobile ? 10 : 22;
  const rPlane = new T.PlaneGeometry(1, 1, 14, 1);
  const ribbonGeo = track(new T.InstancedBufferGeometry().copy(rPlane));
  rPlane.dispose();
  const ribbonSeed = new Float32Array(ribbonCount * 4);
  for (let i = 0; i < ribbonCount; i++) {
    ribbonSeed[i * 4] = (rand() - 0.5) * 32.0;   // x offset
    ribbonSeed[i * 4 + 1] = 0.8 + rand() * 5.8;  // y offset
    ribbonSeed[i * 4 + 2] = (rand() - 0.5) * 32.0; // z offset
    ribbonSeed[i * 4 + 3] = rand() * 6.283;      // phase
  }
  ribbonGeo.setAttribute("aRibbon", new T.InstancedBufferAttribute(ribbonSeed, 4));
  ribbonGeo.instanceCount = ribbonCount;

  const ribbonMat = track(new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime,
      uCamPos,
      uWindStrength,
      uMistColor,
      uSunTint,
      uStarStrength,
    },
    vertexShader: `
      attribute vec4 aRibbon;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uWindStrength;
      varying vec2 vUv;
      varying float vFade;

      void main() {
        float phase = aRibbon.w;
        float speed = 3.2 + uWindStrength * 4.4;
        float travel = mod(uTime * speed + phase * 6.0, 34.0) - 17.0;
        vec3 windAxis = normalize(vec3(0.88, 0.0, 0.47));
        vec3 sideAxis = vec3(-windAxis.z, 0.0, windAxis.x);

        vec3 anchor = vec3(
          uCamPos.x + mod(aRibbon.x - uCamPos.x, 30.0) - 15.0,
          uCamPos.y - 1.2 + aRibbon.y,
          uCamPos.z + mod(aRibbon.z - uCamPos.z, 30.0) - 15.0
        );
        anchor += windAxis * travel;

        float t = uv.x; // 0..1 along ribbon length
        float len = 3.6 + uWindStrength * 2.8;
        float ribbonW = 0.055 + 0.045 * sin(t * 3.14159265);
        float curlY = sin(t * 6.283 + uTime * 2.2 + phase) * 0.28 + sin(t * 3.14159) * 0.16;
        float curlSide = cos(t * 4.5 + uTime * 1.6 + phase) * 0.34;

        vec3 center = anchor + windAxis * ((t - 0.5) * len) + vec3(0.0, curlY, 0.0) + sideAxis * curlSide;
        vec3 toCam = normalize(cameraPosition - center);
        vec3 normalUp = normalize(cross(toCam, windAxis));
        vec3 worldPos = center + normalUp * (position.y * ribbonW);

        float dist = length(cameraPosition - center);
        float distFade = smoothstep(2.0, 5.2, dist) * (1.0 - smoothstep(14.0, 22.0, dist));
        float lifeFade = smoothstep(-17.0, -11.0, travel) * (1.0 - smoothstep(11.0, 17.0, travel));
        vFade = distFade * lifeFade;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float uWindStrength;
      uniform vec3 uMistColor;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      varying vec2 vUv;
      varying float vFade;

      void main() {
        float windAlpha = smoothstep(0.52, 0.95, uWindStrength);
        if (windAlpha < 0.01) discard;
        float along = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float alpha = along * along * smoothstep(0.0, 0.9, across) * vFade * windAlpha * 0.20;
        if (alpha < 0.003) discard;
        vec3 col = mix(uMistColor * 1.15 + vec3(0.14, 0.18, 0.18), uSunTint * 1.05, 0.24 * (1.0 - uStarStrength));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const windRibbons = new T.Mesh(ribbonGeo, ribbonMat);
  windRibbons.frustumCulled = false;
  windRibbons.renderOrder = 7;
  windRibbons.visible = false;
  group.add(windRibbons);

  let lastStrikeCount = -1;
  const boltPos = new T.Vector3();

  return {
    update(time, camera, strikeCount = 0) {
      const reduced = calmMotion?.matches;
      uTime.value = reduced ? 0 : time;
      uCamPos.value.copy(camera.position);

      gpuRain.material.uniforms.uWind.value.set(1.2 + uWindStrength.value * 2.6, -21.5, 0.6 + uWindStrength.value * 1.1);
      gpuRain.update(reduced ? 0 : time, camera.position, uRainStrength.value);

      if (strikeCount !== lastStrikeCount) {
        lastStrikeCount = strikeCount;
        uStrikeSeed.value = 1.0 + strikeCount * 1.73;
      }
      const flashActive = !reduced && uLightningFlash.value > 0.30;
      lightningBolt.visible = flashActive;
      if (flashActive) {
        boltPos.copy(camera.position).addScaledVector(uLightningDir.value, 185);
        boltPos.y = Math.max(camera.position.y + 22, boltPos.y);
        lightningBolt.position.copy(boltPos);
        lightningBolt.lookAt(camera.position.x, boltPos.y, camera.position.z);
      }

      windRibbons.visible = !reduced && uWindStrength.value > 0.54;
    },
    setQuality(tier) {
      gpuRain.mesh.geometry.instanceCount = tier === 2 ? Math.floor(rainCount * 0.55) : rainCount;
    },
  };
}
