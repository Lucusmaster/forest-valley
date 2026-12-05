import * as T from "three";
import { moonLakeZ, riverX, riverHalfWidth, riverStart, rng } from "./terrain.js";
import { sunDirection } from "./valley-sky.js";

export function addCreekMist(scene, mobile, atmosphereUniforms, lake = false, tracked) {
  const random = rng(62137);
  const seeds = [];
  const lowCount = lake ? (mobile ? 5 : 10) : mobile ? 12 : 21;
  const highCount = lake ? 0 : mobile ? 6 : 12;

  // Layer 1: Low creeping creek mist hovering over water bends
  for (let i = 0; i < lowCount; i++) {
    const z = (lake ? moonLakeZ - 9 : riverStart + 6) + (i / (lowCount - 1)) * (lake ? 20 : 96) + (random() - 0.5) * 4;
    seeds.push(
      riverX(z) + (random() - 0.5) * riverHalfWidth(z) * 1.12,
      0.42 + random() * 0.68,
      z,
      6.5 + riverHalfWidth(z) * 0.62 + random() * 10,
      1.0,
    );
  }
  // Layer 2: Upper valley haze drifting through the mid-canopy
  for (let i = 0; i < highCount; i++) {
    const z = -34 + (i / (highCount - 1)) * 88 + (random() - 0.5) * 6;
    seeds.push(
      riverX(z) + (random() - 0.5) * (riverHalfWidth(z) + 12),
      2.35 + random() * 2.15,
      z,
      11.5 + random() * 11.0,
      0.55,
    );
  }

  const plane = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry().copy(plane);
  plane.dispose();
  const layers = new Float32Array(lowCount + highCount);
  const packedSeeds = new Float32Array((lowCount + highCount) * 4);
  for (let i = 0; i < lowCount + highCount; i++) {
    packedSeeds[i * 4] = seeds[i * 5];
    packedSeeds[i * 4 + 1] = seeds[i * 5 + 1];
    packedSeeds[i * 4 + 2] = seeds[i * 5 + 2];
    packedSeeds[i * 4 + 3] = seeds[i * 5 + 3];
    layers[i] = seeds[i * 5 + 4];
  }
  geometry.setAttribute("plume", new T.InstancedBufferAttribute(packedSeeds, 4));
  geometry.setAttribute("plumeLayer", new T.InstancedBufferAttribute(layers, 1));
  geometry.instanceCount = lowCount + highCount;

  const uTime = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: {
      uTime,
      uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0 },
      fogTint: atmosphereUniforms?.uMistColor ?? { value: new T.Color("#adc6cb") },
      weatherMist: { value: 1 },
      mistAlpha: atmosphereUniforms?.uMistAlpha ?? { value: 1.0 },
      uSunDirection: atmosphereUniforms?.uSunDirection ?? { value: sunDirection.clone() },
      uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
      uFogVeil: atmosphereUniforms?.uFogVeil ?? { value: 0.0 },
      uWindStrength: atmosphereUniforms?.uWindStrength ?? { value: 0.24 },
      uLightningFlash: atmosphereUniforms?.uLightningFlash ?? { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 plume;
      attribute float plumeLayer;
      uniform float uTime;
      uniform vec3 uSunDirection;
      uniform float uFogVeil;
      uniform float uWindStrength;
      varying vec2 plumeUv;
      varying float phase;
      varying float visibility;
      varying float vSunScatter;
      varying float vLayer;
      ${lake ? "varying vec3 vMistPoint;" : ""}
      void main() {
        vec3 center = plume.xyz;
        phase = plume.z * 0.46;
        float driftScale = 1.0 + uWindStrength * 1.45;
        center.x += sin(uTime * 0.12 * driftScale + phase) * (0.85 + uWindStrength * 0.95);
        center.z += cos(uTime * 0.082 * driftScale + phase) * (0.44 + uWindStrength * 0.45);
        center.y += uFogVeil * (plumeLayer > 0.8 ? 0.42 : 0.78);
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        float widthScale = 1.0 + uFogVeil * 0.34;
        vec3 point = center + right * position.x * plume.w * widthScale;
        float tall = (plumeLayer > 0.8 ? (0.72 + center.y * 0.76) : (1.75 + center.y * 0.35)) * (1.0 + uFogVeil * 0.36);
        point.y += position.y * tall;
        vec3 toMist = center - cameraPosition;
        float distanceToMist = length(toMist);
        float nearFade = plumeLayer > 0.8 ? smoothstep(2.6, 11.0, distanceToMist) : smoothstep(7.0, 20.0, distanceToMist);
        float farFade = 1.0 - smoothstep(37.0, 88.0, distanceToMist);
        visibility = nearFade * farFade;
        vSunScatter = pow(max(0.0, dot(normalize(toMist), normalize(uSunDirection))), 3.0);
        vLayer = plumeLayer;
        plumeUv = uv * 2.0 - 1.0;
        ${lake ? "vMistPoint = point;" : ""}
        gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 fogTint;
      uniform float mistAlpha;
      uniform float weatherMist;
      uniform float uTime;
      uniform vec3 uSunTint;
      uniform float uLightningFlash;
      varying vec2 plumeUv;
      varying float phase;
      varying float visibility;
      varying float vSunScatter;
      varying float vLayer;
      ${lake ? "uniform float uStarStrength; varying vec3 vMistPoint;" : ""}
      void main() {
        float u = plumeUv.x;
        float v = plumeUv.y + sin(u * 4.0 + phase + uTime * 0.15) * 0.105;
        float cloud = 1.0 - smoothstep(0.05, 1.0, u * u + v * v);
        float folds = 0.70 + 0.17 * sin(u * 5.0 + v * 3.0 + phase)
          + 0.13 * sin(u * 13.0 - v * 4.0 - uTime * 0.27);
        float uneven = 0.48 + 0.52 * sin(u * 2.4 + phase) * sin(u * 2.4 + phase);
        vec3 tint = mix(fogTint, fogTint * 0.72 + uSunTint * 0.42, vSunScatter * 0.45);
        tint += vec3(0.32, 0.42, 0.68) * uLightningFlash * 0.35;
        float baseAlpha = vLayer > 0.8 ? 0.079 : 0.046;
        ${lake ? `
        // World-space ripples stay aligned across the overlapping camera-facing plumes.
        vec2 p = vMistPoint.xz;
        float night = pow(clamp(uStarStrength, 0.0, 1.0), 0.48);
        float drift = sin(dot(p, vec2(0.31, -0.43)) + uTime * 0.42);
        float breath = 0.64 + 0.24 * sin(dot(p, vec2(0.14, 0.29)) - uTime * 0.53 + drift);
        float wave = sin(dot(p, vec2(1.25, 3.9)) - uTime * 1.42 + drift * 1.65);
        float brokenCrest = smoothstep(0.48, 1.0, 0.5 + 0.5 * sin(p.x * 2.3 - p.y * 0.62 + uTime * 0.71));
        float lowVeil = 1.0 - smoothstep(0.15, 0.86, vMistPoint.y);
        float shimmer = smoothstep(0.68, 0.99, wave) * brokenCrest * lowVeil;
        vec3 jade = mix(vec3(0.18, 0.49, 0.46), vec3(0.69, 0.84, 0.85), breath + shimmer * 0.1);
        tint = mix(tint, jade, night * (0.36 + 0.34 * breath));
        tint += vec3(0.24, 0.34, 0.35) * shimmer * night;
        baseAlpha *= 0.82 + night * (0.27 * breath + 0.2 * shimmer);
        ` : ""}
        gl_FragColor = vec4(tint, cloud * cloud * folds * uneven * visibility * baseAlpha * mistAlpha * weatherMist);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mist = new T.Mesh(geometry, material);
  tracked?.add(geometry);
  tracked?.add(material);
  mist.frustumCulled = false;
  mist.renderOrder = 5;
  scene.add(mist);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  return (time, strength = 1) => {
    material.uniforms.weatherMist.value = strength;
    uTime.value = calm.matches ? 0 : time * (lake ? .47 : 1);
  };
}

export function addSunShafts(scene, mobile, atmosphereUniforms) {
  const random = rng(91834);
  const anchors = [
    // Forest glade & entrance clearing
    [-34.5, 5.8, 22.0, 2.6, 11.5],
    [-28.0, 6.2, 24.5, 3.1, 13.0],
    [-21.0, 5.4, 21.0, 2.8, 12.0],
    // Mirror bay & lotus shallows
    [riverX(19) - 2.2, 5.6, 19.5, 3.4, 13.5],
    [riverX(14) + 1.2, 5.4, 14.0, 2.9, 12.5],
    [riverX(24) + 1.6, 6.2, 24.5, 3.3, 14.0],
    // Wooden bridge & mid-creek
    [riverX(-8) - 1.5, 5.8, -8.0, 3.0, 12.5],
    [riverX(2) + 0.8, 5.2, 2.0, 2.7, 11.5],
    // Waterfall & canyon rocks
    [riverX(31) + 2.8, 7.6, 30.8, 3.5, 14.5],
    [riverX(34) + 3.2, 8.2, 34.2, 3.1, 14.5],
    // Fishing dock & upper bends
    [riverX(-24) - 0.5, 5.4, -24.5, 2.8, 12.0],
    [riverX(-16) + 1.0, 5.8, -16.5, 2.7, 12.0],
    // North ridge & overlook slope
    [-19.5, 8.8, -41.5, 3.2, 13.0],
    [22.5, 8.6, -18.5, 3.4, 13.5],
    [32.5, 10.6, -30.5, 3.6, 14.0],
    [-40.0, 7.2, 12.0, 2.8, 12.5],
    [-36.0, 6.8, -4.0, 2.9, 12.0],
    [16.0, 6.4, 10.0, 3.0, 12.5],
  ];
  const active = mobile ? anchors.slice(0, 10) : anchors;
  const plane = new T.PlaneGeometry(1, 1, 1, 1);
  const geometry = new T.InstancedBufferGeometry().copy(plane);
  plane.dispose();

  const originAttr = new Float32Array(active.length * 4);
  const metaAttr = new Float32Array(active.length * 2);
  active.forEach(([x, y, z, width, len], i) => {
    originAttr[i * 4] = x;
    originAttr[i * 4 + 1] = y;
    originAttr[i * 4 + 2] = z;
    originAttr[i * 4 + 3] = width;
    metaAttr[i * 2] = len;
    metaAttr[i * 2 + 1] = random() * Math.PI * 2;
  });
  geometry.setAttribute("shaftOrigin", new T.InstancedBufferAttribute(originAttr, 4));
  geometry.setAttribute("shaftMeta", new T.InstancedBufferAttribute(metaAttr, 2));
  geometry.instanceCount = active.length;

  const clock = { value: 0 };
  const visibleFlag = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: {
      clock,
      uVisible: visibleFlag,
      uSunDirection: atmosphereUniforms?.uSunDirection ?? { value: sunDirection.clone() },
      uShaftColor: atmosphereUniforms?.uShaftColor ?? { value: new T.Color("#ffd19a") },
      uShaftOpacity: atmosphereUniforms?.uShaftOpacity ?? { value: 1.0 },
      uWeatherClear: atmosphereUniforms?.uWeatherClear ?? { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 shaftOrigin;
      attribute vec2 shaftMeta;
      uniform vec3 uSunDirection;
      uniform float clock;
      varying vec2 vShaftUv;
      varying float vPhase;
      varying float vFade;
      void main() {
        vec3 sun = normalize(uSunDirection);
        // Clamp shaft steepness slightly so beams remain angled overhead even at grazing sunset.
        vec3 beamDir = normalize(vec3(-sun.x, -max(0.28, sun.y), -sun.z));
        vec3 topPos = shaftOrigin.xyz + sun * 3.2;
        float t = 0.5 - position.y;
        vec3 center = topPos + beamDir * (t * shaftMeta.x);
        vec3 toCam = normalize(cameraPosition - center);
        vec3 side = cross(toCam, beamDir);
        float sideLen = length(side);
        side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

        float width = shaftOrigin.w * mix(0.45, 1.55, t);
        vec3 worldPos = center + side * (position.x * width);

        float dist = length(cameraPosition - topPos);
        float distFade = smoothstep(3.5, 11.0, dist) * (1.0 - smoothstep(42.0, 88.0, dist));
        float angleFade = 1.0 - smoothstep(0.76, 0.96, abs(dot(toCam, beamDir)));
        float forwardAlign = 0.45 + 0.55 * pow(max(0.0, dot(normalize(topPos - cameraPosition), sun)), 1.6);
        vFade = distFade * angleFade * forwardAlign;
        vPhase = shaftMeta.y;
        vShaftUv = vec2(uv.x, t);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float clock;
      uniform float uVisible;
      uniform vec3 uShaftColor;
      uniform float uShaftOpacity;
      uniform float uWeatherClear;
      varying vec2 vShaftUv;
      varying float vPhase;
      varying float vFade;
      void main() {
        float across = sin(clamp(vShaftUv.x, 0.0, 1.0) * 3.14159265);
        float edge = across * across * across;
        float along = smoothstep(0.0, 0.20, vShaftUv.y) * (1.0 - smoothstep(0.46, 1.0, vShaftUv.y));
        float streaks = 0.68
          + 0.20 * sin(vShaftUv.x * 11.0 + vPhase + clock * 0.24)
          + 0.12 * sin(vShaftUv.x * 23.0 - vShaftUv.y * 4.0 - clock * 0.38 + vPhase * 1.7);
        float pulse = 0.84 + 0.16 * sin(clock * 0.35 + vPhase);
        float weatherGate = 0.08 + 0.92 * uWeatherClear;
        float alpha = edge * along * streaks * pulse * vFade * uShaftOpacity * weatherGate * uVisible * 0.088;
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(uShaftColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const shafts = new T.Mesh(geometry, material);
  shafts.frustumCulled = false;
  shafts.renderOrder = 6;
  scene.add(shafts);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  return {
    update(time) {
      clock.value = calm.matches ? 0 : time;
    },
    setEnabled(flag) {
      visibleFlag.value = flag ? 1 : 0;
      shafts.visible = Boolean(flag);
    },
  };
}
