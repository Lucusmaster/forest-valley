import * as T from "three";
import { ground, rng } from "./terrain.js";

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

  // --- 1. Multi-layer Instanced Rain Streaks ---
  const streakCount = mobile ? 320 : 680;
  const baseQuad = new T.PlaneGeometry(1, 1);
  const streakGeo = track(new T.InstancedBufferGeometry().copy(baseQuad));
  baseQuad.dispose();

  const streakSeed = new Float32Array(streakCount * 4);
  const streakMeta = new Float32Array(streakCount * 2);
  for (let i = 0; i < streakCount; i++) {
    streakSeed[i * 4] = rand() * 34.0;     // x in wrap volume
    streakSeed[i * 4 + 1] = rand() * 19.0; // y in wrap volume
    streakSeed[i * 4 + 2] = rand() * 34.0; // z in wrap volume
    streakSeed[i * 4 + 3] = rand();        // phase & speed variation
    streakMeta[i * 2] = 0.014 + rand() * 0.014;      // thickness
    streakMeta[i * 2 + 1] = 0.52 + rand() * 0.52;    // streak length
  }
  streakGeo.setAttribute("aSeed", new T.InstancedBufferAttribute(streakSeed, 4));
  streakGeo.setAttribute("aMeta", new T.InstancedBufferAttribute(streakMeta, 2));
  streakGeo.instanceCount = streakCount;

  const streakMat = track(new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime,
      uCamPos,
      uRainStrength,
      uWindStrength,
      uFogColor,
      uSunTint,
      uStarStrength,
      uLightningFlash,
    },
    vertexShader: `
      attribute vec4 aSeed;
      attribute vec2 aMeta;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uWindStrength;
      varying vec2 vUv;
      varying float vFade;
      varying float vGlint;

      void main() {
        float speed = 12.5 + aSeed.w * 5.5;
        vec2 boxXZ = vec2(34.0);
        float boxY = 19.0;

        float windLeanX = (0.9 + uWindStrength * 2.4);
        float windLeanZ = (0.35 + uWindStrength * 0.9);
        vec3 fallVel = vec3(windLeanX, -speed, windLeanZ);
        vec3 fallDir = normalize(fallVel);

        // World-anchored wrapping volume around camera so walking feels natural.
        vec3 worldBase;
        worldBase.x = uCamPos.x + mod(aSeed.x + uTime * windLeanX - uCamPos.x, boxXZ.x) - boxXZ.x * 0.5;
        worldBase.y = uCamPos.y + mod(aSeed.y - uTime * speed - uCamPos.y, boxY) - 6.0;
        worldBase.z = uCamPos.z + mod(aSeed.z + uTime * windLeanZ - uCamPos.z, boxXZ.y) - boxXZ.y * 0.5;

        vec3 toCam = cameraPosition - worldBase;
        float dist = length(toCam);
        vec3 side = cross(normalize(toCam), fallDir);
        float sideLen = length(side);
        side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

        float width = aMeta.x * (1.0 + dist * 0.028);
        float len = aMeta.y * (0.85 + 0.35 * uWindStrength);
        vec3 worldPos = worldBase + side * (position.x * width) - fallDir * (position.y * len);

        float nearFade = smoothstep(1.1, 3.2, dist);
        float farFade = 1.0 - smoothstep(11.0, 17.5, dist);
        float heightFade = smoothstep(-2.0, 1.5, worldBase.y);
        vFade = nearFade * farFade * heightFade;
        vGlint = 0.65 + 0.35 * sin(aSeed.w * 43.0 + uTime * 3.1);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float uRainStrength;
      uniform vec3 uFogColor;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      uniform float uLightningFlash;
      varying vec2 vUv;
      varying float vFade;
      varying float vGlint;

      void main() {
        float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
        across = smoothstep(0.0, 0.85, across);
        // Tapered raindrop streak: sharper bright head, soft dissolving tail
        float along = smoothstep(0.0, 0.20, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float alpha = across * along * vFade * uRainStrength * 0.64 * vGlint;
        if (alpha < 0.004) discard;
        vec3 baseCol = mix(uFogColor * 1.28 + vec3(0.22, 0.28, 0.34), uSunTint * 0.96, 0.18 * (1.0 - uStarStrength));
        baseCol = mix(baseCol, vec3(0.70, 0.82, 0.98), uStarStrength * 0.55);
        baseCol += vec3(0.55, 0.68, 0.95) * uLightningFlash * 0.65;
        gl_FragColor = vec4(baseCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const rainStreaks = new T.Mesh(streakGeo, streakMat);
  rainStreaks.frustumCulled = false;
  rainStreaks.renderOrder = 7;
  rainStreaks.visible = false;
  group.add(rainStreaks);

  // --- 2. Distant Soft Rain Curtains (sweeping atmospheric rain sheets) ---
  const curtainCount = mobile ? 8 : 14;
  const cQuad = new T.PlaneGeometry(1, 1);
  const curtainGeo = track(new T.InstancedBufferGeometry().copy(cQuad));
  cQuad.dispose();
  const curtainData = new Float32Array(curtainCount * 4);
  for (let i = 0; i < curtainCount; i++) {
    const a = (i / curtainCount) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const r = 16 + rand() * 20;
    curtainData[i * 4] = a;
    curtainData[i * 4 + 1] = r;
    curtainData[i * 4 + 2] = 14 + rand() * 14; // width
    curtainData[i * 4 + 3] = rand() * 6.283;   // phase
  }
  curtainGeo.setAttribute("aCurtain", new T.InstancedBufferAttribute(curtainData, 4));
  curtainGeo.instanceCount = curtainCount;

  const curtainMat = track(new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime,
      uCamPos,
      uRainStrength,
      uWindStrength,
      uFogColor,
      uMistColor,
      uLightningFlash,
    },
    vertexShader: `
      attribute vec4 aCurtain;
      uniform float uTime;
      uniform vec3 uCamPos;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float angle = aCurtain.x + sin(uTime * 0.04 + aCurtain.w) * 0.14;
        float radius = aCurtain.y;
        vec3 center = vec3(
          uCamPos.x + cos(angle) * radius,
          uCamPos.y + 4.5,
          uCamPos.z + sin(angle) * radius
        );
        vec3 right = normalize(vec3(-sin(angle), 0.0, cos(angle)));
        vec3 worldPos = center + right * (position.x * aCurtain.z) + vec3(0.0, position.y * 18.0, 0.0);
        vUv = uv;
        vPhase = aCurtain.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uRainStrength;
      uniform float uWindStrength;
      uniform vec3 uFogColor;
      uniform vec3 uMistColor;
      uniform float uLightningFlash;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float slant = (0.08 + uWindStrength * 0.12);
        vec2 uv = vec2(vUv.x + vUv.y * slant, vUv.y + uTime * 1.45);
        float sheet1 = 0.5 + 0.5 * sin(uv.x * 38.0 + vPhase * 5.0 + sin(uv.y * 2.5));
        float sheet2 = 0.5 + 0.5 * sin(uv.x * 74.0 - vPhase * 3.0 + uv.y * 4.0);
        float streaks = pow(sheet1 * 0.65 + sheet2 * 0.35, 2.2);
        float edgeX = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float edgeY = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        float alpha = edgeX * edgeX * edgeY * (0.28 + 0.72 * streaks) * uRainStrength * 0.11;
        if (alpha < 0.002) discard;
        vec3 col = mix(uFogColor, uMistColor, 0.45) + vec3(0.32, 0.44, 0.72) * uLightningFlash * 0.45;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const rainCurtains = new T.Mesh(curtainGeo, curtainMat);
  rainCurtains.frustumCulled = false;
  rainCurtains.renderOrder = 6;
  rainCurtains.visible = false;
  group.add(rainCurtains);

  // --- 3. Ground Rain Splash Crowns (terrain-conforming micro-splashes) ---
  const splashCount = mobile ? 42 : 84;
  const sQuad = new T.PlaneGeometry(1, 1);
  const splashGeo = track(new T.InstancedBufferGeometry().copy(sQuad));
  sQuad.dispose();
  const splashPos = new Float32Array(splashCount * 4); // x, y, z, phase
  const splashOffsets = Array.from({ length: splashCount }, () => [
    (rand() - 0.5) * 20,
    (rand() - 0.5) * 20,
    rand(),
  ]);
  const splashAttr = new T.InstancedBufferAttribute(splashPos, 4).setUsage(T.DynamicDrawUsage);
  splashGeo.setAttribute("aSplash", splashAttr);
  splashGeo.instanceCount = splashCount;

  const splashMat = track(new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime,
      uRainStrength,
      uFogColor,
      uLightningFlash,
    },
    vertexShader: `
      attribute vec4 aSplash;
      uniform float uTime;
      varying vec2 vUv;
      varying float vLife;
      varying float vDistFade;
      void main() {
        float life = fract(uTime * 2.6 + aSplash.w);
        float expand = 0.08 + life * 0.24;
        float height = 0.05 + sin(life * 3.14159265) * 0.13;
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 worldPos = aSplash.xyz + right * (position.x * expand) + vec3(0.0, (position.y + 0.5) * height, 0.0);
        float d = length(cameraPosition - aSplash.xyz);
        vDistFade = smoothstep(1.2, 3.0, d) * (1.0 - smoothstep(10.0, 15.5, d));
        vLife = life;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float uRainStrength;
      uniform vec3 uFogColor;
      uniform float uLightningFlash;
      varying vec2 vUv;
      varying float vLife;
      varying float vDistFade;
      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float crown = smoothstep(0.95, 0.18, abs(p.x)) * smoothstep(0.0, 0.28, p.y) * smoothstep(1.0, 0.15, p.y);
        float ring = smoothstep(0.32, 0.0, abs(length(vec2(p.x, (p.y - 0.15) * 2.2)) - (0.35 + vLife * 0.55)));
        float env = sin(vLife * 3.14159265);
        float alpha = (crown * 0.55 + ring * 0.65) * env * vDistFade * uRainStrength * 0.34;
        if (alpha < 0.004) discard;
        vec3 col = mix(uFogColor * 1.2 + vec3(0.18, 0.24, 0.28), vec3(0.82, 0.90, 1.0), 0.35 + uLightningFlash * 0.4);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const rainSplashes = new T.Mesh(splashGeo, splashMat);
  rainSplashes.frustumCulled = false;
  rainSplashes.renderOrder = 7;
  rainSplashes.visible = false;
  group.add(rainSplashes);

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

  let lastSplashUpdate = -Infinity;
  let lastStrikeCount = -1;
  const boltPos = new T.Vector3();

  return {
    update(time, camera, strikeCount = 0) {
      const reduced = calmMotion?.matches;
      uTime.value = reduced ? 0 : time;
      uCamPos.value.copy(camera.position);

      const rainActive = uRainStrength.value > 0.02;
      rainStreaks.visible = rainActive;
      rainCurtains.visible = rainActive;
      rainSplashes.visible = rainActive && !reduced;

      if (rainSplashes.visible && time - lastSplashUpdate > 0.14) {
        lastSplashUpdate = time;
        const cx = Math.floor(camera.position.x / 2) * 2;
        const cz = Math.floor(camera.position.z / 2) * 2;
        for (let i = 0; i < splashCount; i++) {
          const [ox, oz, phase] = splashOffsets[i];
          const wx = cx + ox;
          const wz = cz + oz;
          const wy = Math.max(0.03, ground(wx, wz)) + 0.02;
          splashPos[i * 4] = wx;
          splashPos[i * 4 + 1] = wy;
          splashPos[i * 4 + 2] = wz;
          splashPos[i * 4 + 3] = phase;
        }
        splashAttr.needsUpdate = true;
      }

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
      streakGeo.instanceCount = tier === 2 ? Math.floor(streakCount * 0.55) : streakCount;
      curtainGeo.instanceCount = tier === 2 ? Math.floor(curtainCount * 0.5) : curtainCount;
      splashGeo.instanceCount = tier === 2 ? Math.floor(splashCount * 0.45) : splashCount;
    },
  };
}
