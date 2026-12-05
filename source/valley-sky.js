import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute,
  Mesh, ShaderMaterial, Vector2, Vector3,
} from "three";

export const skyHeading = new Vector2(2, -0.10);
export const sunDirection = new Vector3(0.87, 0.19, 0.43).normalize();

// Shared sky dome & water reflection shader: painterly gouache foundation +
// physical atmospheric gradient, sculpted Sun/Moon, Milky Way, two-layer
// volumetric-feel drifting clouds, storm sheet-lightning, and seamless horizon fog.
export const skyShader = `
  uniform sampler2D panorama;
  uniform vec2 panoramaHeading;
  uniform vec3 sunDirection;
  uniform vec3 uSkyCool;
  uniform vec3 uSkyWarm;
  uniform vec3 uSunTint;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uStarStrength;
  uniform float uSkyTime;
  uniform float uCloudCover;
  uniform float uCloudDarkness;
  uniform float uCloudPhase;
  uniform float uFogVeil;
  uniform float uLightningFlash;
  uniform vec3 uLightningDir;
  uniform float uShaderDetail;

  float skyStarHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float skyNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = skyStarHash(i);
    float b = skyStarHash(i + vec2(1.0, 0.0));
    float c = skyStarHash(i + vec2(0.0, 1.0));
    float d = skyStarHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float skyFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      if (i >= 2 && uShaderDetail < 0.45) break;
      v += a * skyNoise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return uShaderDetail < 0.45 ? v * 1.33 : v;
  }

  float starFieldLayer(vec2 coord, float threshold, float time, out float tintSeed) {
    vec2 cell = floor(coord);
    vec2 local = fract(coord) - 0.5;
    float rnd = skyStarHash(cell);
    tintSeed = skyStarHash(cell + 73.4);
    if (rnd < threshold) return 0.0;
    vec2 jitter = (vec2(skyStarHash(cell + 19.1), skyStarHash(cell + 47.7)) - 0.5) * 0.64;
    float d = length(local - jitter);
    float twinkle = 0.66 + 0.34 * sin(time * (1.3 + rnd * 2.4) + rnd * 37.7);
    float radius = mix(0.048, 0.132, (rnd - threshold) / (1.0 - threshold));
    return smoothstep(radius, 0.0, d) * twinkle;
  }

  vec3 skyRadiance(vec3 ray) {
    float elevation = asin(clamp(ray.y, -1.0, 1.0));
    float heading = atan(ray.x, -ray.z) / 6.2831853;
    vec2 coordinates = vec2(heading * panoramaHeading.x + panoramaHeading.y,
      clamp(0.055 + 0.94 * pow(max(0.0, ray.y), 0.82), 0.006, 0.996));
    vec3 painted = texture2D(panorama, coordinates).rgb;

    vec3 sunDir = normalize(sunDirection);
    float facing = max(0.0, dot(ray, sunDir));
    float warm = pow(facing, 4.5);
    float night = clamp(uStarStrength, 0.0, 1.0);
    float lowSun = 1.0 - smoothstep(0.18, 0.58, sunDir.y);

    // 1. Painterly gouache base blended with physical Rayleigh/Mie zenith-to-horizon gradient.
    float value = dot(painted, vec3(0.25, 0.55, 0.20));
    float paintedCloud = smoothstep(0.035, 0.46, painted.r - painted.b);
    vec3 dusk = value * mix(uSkyCool, uSkyWarm, paintedCloud);
    dusk += mix(vec3(0.015, 0.027, 0.06), vec3(0.006, 0.012, 0.032), night);

    float sunBrush = mix(0.055 + 0.82 * warm, 0.04 + 0.24 * warm, night) * (1.0 - uCloudDarkness * 0.68);
    vec3 warmPainted = painted * mix(vec3(1.08, 0.91, 0.84), uSunTint * 0.72, night);
    vec3 gouacheSky = mix(dusk, warmPainted, sunBrush);

    // Physical atmospheric dome gradient (deep zenith -> luminous horizon + Belt of Venus).
    float zenithT = pow(clamp(ray.y, 0.0, 1.0), 0.56);
    vec3 zenithTone = mix(uSkyCool * 0.46, vec3(0.022, 0.044, 0.115), night);
    vec3 midTone = mix(uSkyHorizon * 1.48, uSkyCool * 0.34, night);
    vec3 physSky = mix(midTone, zenithTone, zenithT);
    // Warm golden/peach horizon scatter band around low sun (morning & dusk).
    float horizonBand = exp(-max(0.0, ray.y) * 5.8);
    physSky += uSunTint * horizonBand * (0.18 + 0.44 * pow(facing, 2.2)) * (0.45 + 0.55 * lowSun) * (1.0 - night * 0.78) * (1.0 - uCloudDarkness * 0.72);
    // Subtle anti-solar Belt of Venus blush near the opposite horizon at dusk/morning.
    float antiSun = max(0.0, dot(ray, normalize(vec3(-sunDir.x, 0.14, -sunDir.z))));
    physSky += vec3(0.18, 0.11, 0.16) * pow(antiSun, 2.5) * horizonBand * lowSun * (1.0 - night) * (1.0 - uCloudDarkness * 0.75);

    // Keep the beloved gouache brushstroke soul in clear skies; lean into smooth
    // atmospheric tone when overcast, rainy, or foggy so static painted clouds stay hidden.
    float paintKeep = mix(0.62, 0.14, clamp(uCloudCover * 0.75 + uFogVeil * 0.65, 0.0, 1.0));
    vec3 sky = mix(physSky, gouacheSky, paintKeep);

    // Overcast & storm sky desaturation/mood shift.
    float skyLuma = dot(sky, vec3(0.2126, 0.7152, 0.0722));
    vec3 stormTone = mix(vec3(skyLuma) * vec3(0.86, 0.92, 1.0), uFogColor * mix(0.95, 0.58, uCloudDarkness), 0.55);
    sky = mix(sky, stormTone, clamp(uCloudDarkness * 0.62 + uFogVeil * 0.35, 0.0, 0.85));

    // 2. Night stars & Milky Way dust band (before clouds so clouds naturally occlude stars).
    if (night > 0.01 && ray.y > 0.03) {
      float starVis = smoothstep(0.04, 0.30, ray.y) * (1.0 - smoothstep(0.92, 0.996, facing)) * (1.0 - uFogVeil * 0.88);
      if (uShaderDetail > 0.45) {
        // Soft diagonal Milky Way ribbon across zenith
        vec3 galRay = normalize(vec3(ray.x * 0.82 - ray.z * 0.57, ray.y, ray.x * 0.57 + ray.z * 0.82));
        float galBand = exp(-pow((galRay.x * 0.78 + galRay.y * 0.32 - 0.12) * 3.4, 2.0));
        float galDust = skyFbm(galRay.xz / (galRay.y + 0.35) * 2.6 + vec2(3.1, 7.4));
        float galDetail = smoothstep(0.32, 0.78, galDust);
        vec3 milkyWay = mix(vec3(0.08, 0.13, 0.24), vec3(0.22, 0.26, 0.36), galDetail) * galBand * galDetail;
        sky += milkyWay * night * starVis * 0.42;
      }

      vec2 az = vec2(heading * 146.0 * cos(elevation * 0.82), elevation * 116.0);
      float t1 = 0.0, t2 = 0.0;
      float s1 = starFieldLayer(az, 0.970, uSkyTime, t1);
      float s2 = 0.68 * starFieldLayer(az * 1.82 + vec2(31.2, 11.7), 0.978, uSkyTime * 1.18, t2);
      vec3 c1 = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.92, 0.76), t1);
      vec3 c2 = mix(vec3(0.84, 0.92, 1.0), vec3(0.96, 0.88, 1.0), t2);
      sky += (c1 * s1 + c2 * s2) * starVis * night * 1.25;
    }

    // 3. Sculpted Sun (day/morning/dusk) & Moon with maria + halo (twilight).
    float clearDisk = (1.0 - uCloudDarkness * 0.86) * (1.0 - uFogVeil * 0.82);
    if (night < 0.72) {
      float dayWeight = 1.0 - smoothstep(0.25, 0.72, night);
      float sunCore = smoothstep(0.99968, 0.99990, facing);
      float sunCorona = pow(facing, 12.0) * 0.14 + pow(facing, 64.0) * 0.28 + pow(facing, 420.0) * 0.56;
      sky += uSunTint * (sunCorona * (0.28 + 0.72 * clearDisk) + sunCore * 3.8 * clearDisk) * dayWeight;
    }
    if (night > 0.18) {
      float moonWeight = smoothstep(0.18, 0.62, night);
      float moonDisc = smoothstep(0.99918, 0.99952, facing);
      // Tangent-space lunar maria pattern on the moon disc
      vec3 upRef = abs(sunDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 mRight = normalize(cross(upRef, sunDir));
      vec3 mUp = cross(sunDir, mRight);
      vec2 moonUv = vec2(dot(ray - sunDir, mRight), dot(ray - sunDir, mUp)) * 28.0;
      float maria = skyNoise(moonUv * 1.7 + vec2(4.2, 1.8)) * 0.6 + skyNoise(moonUv * 3.8 + vec2(9.1, 6.3)) * 0.4;
      float limb = clamp(1.0 - dot(moonUv, moonUv) * 0.45, 0.55, 1.0);
      vec3 moonFace = mix(vec3(0.76, 0.83, 0.92), vec3(1.04, 1.02, 0.96), smoothstep(0.32, 0.74, maria)) * limb;
      // Soft lunar corona + poetic mist halo (月晕)
      float moonCorona = pow(facing, 18.0) * 0.16 + pow(facing, 110.0) * 0.34;
      float moonRing = exp(-pow((acos(clamp(facing, -1.0, 1.0)) - 0.13) / 0.032, 2.0)) * (0.045 + 0.085 * uFogVeil);
      vec3 moonGlow = vec3(0.74, 0.86, 1.0) * (moonCorona * (0.35 + 0.65 * clearDisk) + moonRing);
      sky += (moonGlow + moonFace * moonDisc * 2.25 * (0.22 + 0.78 * clearDisk)) * moonWeight;
    }

    // 4. Two-layer procedural drifting clouds (high silky cirrus + mid volumetric cumulus/stratus).
    if (ray.y > 0.005) {
      float domeFade = smoothstep(0.008, 0.18, ray.y);
      vec2 cloudPlane = ray.xz / (ray.y + 0.175);
      vec2 windDir = normalize(vec2(0.84, 0.54));

      // Layer A: High-altitude wispy cirrus clouds (skipped in low-end shader LOD)
      if (uShaderDetail > 0.45) {
        vec2 cirrusUv = cloudPlane * vec2(0.42, 0.78) + windDir * (uCloudPhase * 0.011);
        float cWarp = skyNoise(cirrusUv * 1.4 + vec2(2.3, 8.7));
        float cirrusRaw = skyFbm(cirrusUv * 2.1 + vec2(cWarp * 0.75, -cWarp * 0.4));
        float cirrus = smoothstep(0.54 - uCloudCover * 0.16, 0.84, cirrusRaw) * domeFade * (1.0 - uCloudDarkness * 0.55);
        vec3 cirrusColor = mix(
          mix(vec3(0.95, 0.96, 0.99), uSunTint * 1.15, 0.32 + 0.45 * pow(facing, 2.4)),
          vec3(0.46, 0.58, 0.78),
          night
        );
        sky = mix(sky, cirrusColor, cirrus * 0.36);
      }

      // Layer B: Mid-altitude sculpted cumulus / stratocumulus / storm deck
      vec2 drift = windDir * (uCloudPhase * 0.022);
      vec2 cuUv = cloudPlane * 0.46 + drift;
      vec2 warp = uShaderDetail > 0.45
        ? vec2(skyNoise(cuUv * 1.35 + vec2(5.2, 1.3)), skyNoise(cuUv * 1.35 + vec2(1.7, 9.2)))
        : vec2(0.5);
      float baseField = skyFbm(cuUv * 1.65 + (warp - 0.5) * 0.68);
      float detailField = uShaderDetail > 0.45 ? skyNoise(cuUv * 4.8 - drift * 0.6) : 0.5;
      float shape = baseField * 0.82 + detailField * 0.18;

      float covThreshold = mix(0.65, 0.28, clamp(uCloudCover, 0.0, 1.0));
      float cloudDensity = smoothstep(covThreshold, covThreshold + mix(0.20, 0.30, uCloudCover), shape);
      cloudDensity *= domeFade;

      if (cloudDensity > 0.004) {
        // Directional 1-step self-shadowing toward Sun/Moon (fast approximation in low-end LOD)
        float shadowDensity = cloudDensity * 0.65;
        if (uShaderDetail > 0.45) {
          vec2 sunStep = normalize(sunDir.xz + vec2(0.0001)) * 0.11;
          float shadowSample = skyFbm((cuUv + sunStep) * 1.65 + (warp - 0.5) * 0.68);
          shadowDensity = smoothstep(covThreshold - 0.05, covThreshold + 0.28, shadowSample);
        }
        float sunLit = exp(-shadowDensity * mix(1.95, 2.75, uCloudDarkness));
        float silverLining = pow(facing, 6.0) * exp(-cloudDensity * 1.35) * (1.0 - uCloudDarkness * 0.45);

        // Cloud palette harmonized with active time-of-day & weather
        vec3 dayLit = mix(vec3(1.02, 1.01, 0.99), uSunTint * 1.22, 0.26 + 0.48 * lowSun);
        vec3 dayShade = mix(uSkyCool * 0.38 + vec3(0.14, 0.19, 0.27), vec3(0.15, 0.19, 0.26), uCloudDarkness);
        vec3 nightLit = vec3(0.34, 0.45, 0.64) + vec3(0.24, 0.30, 0.44) * pow(facing, 3.0);
        vec3 nightShade = vec3(0.06, 0.09, 0.17);

        vec3 litCol = mix(dayLit, nightLit, night);
        vec3 shadeCol = mix(dayShade, nightShade, night);
        // Darken storm cloud bellies while preserving sunlit ridge contrast
        litCol = mix(litCol, shadeCol * 1.18, uCloudDarkness * 0.48);
        shadeCol *= mix(1.0, 0.54, uCloudDarkness);

        vec3 cloudCol = mix(shadeCol, litCol, clamp(sunLit * 0.92 + 0.08, 0.0, 1.0));
        cloudCol += uSunTint * silverLining * mix(0.72, 0.38, night);

        // Internal cloud-to-cloud sheet lightning illumination during thunder!
        if (uLightningFlash > 0.005) {
          float boltAlign = pow(max(0.0, dot(ray, normalize(uLightningDir))), 4.5);
          float vein = exp(-cloudDensity * 1.35) * (0.45 + 0.55 * detailField);
          vec3 boltColor = vec3(0.68, 0.82, 1.15);
          cloudCol += boltColor * uLightningFlash * (0.28 + 1.45 * boltAlign) * (0.35 + 0.65 * vein);
        }

        float cloudAlpha = clamp(cloudDensity * mix(0.84, 0.96, uCloudCover), 0.0, 0.96);
        sky = mix(sky, cloudCol, cloudAlpha);
      }
    }

    // 5. Distant sheet-lightning sky glow even through thin breaks.
    if (uLightningFlash > 0.005) {
      float flashGlow = pow(max(0.0, dot(ray, normalize(uLightningDir))), 7.0);
      sky += vec3(0.28, 0.38, 0.68) * uLightningFlash * (0.08 + 0.52 * flashGlow);
    }

    // 6. Seamless horizon & valley-fog integration (eliminates hard seam above ridges).
    float fogBandTop = 0.035 + uFogVeil * 0.28;
    float horizonMix = smoothstep(-0.14, fogBandTop, elevation);
    vec3 horizonTarget = mix(uSkyHorizon, uFogColor, 0.48 + 0.48 * uFogVeil);
    horizonTarget += uSunTint * pow(facing, 4.0) * 0.12 * (1.0 - night * 0.7) * (1.0 - uCloudDarkness * 0.6);
    sky = mix(horizonTarget, sky, horizonMix);

    return sky;
  }
`;

// Two solid ridge lines have different profiles and real parallax from the
// overlook. Drifting mountain-waist cloud bands and weather-reactive haze
// merge the distant silhouettes seamlessly into the valley atmosphere.
export function createFarRidges(atmosphereUniforms) {
  const positions = [], colors = [], ridgeMeta = [], indices = [];
  const steps = 384;
  const haze = new Color("#9dacb3");
  const sunset = new Color("#ceaa98");
  const shadow = new Color(), crest = new Color(), tint = new Color();
  for (const [radius, height, amplitude, phase, low, high] of [
    [236, 38, 21, 1.7, "#a5afbf", "#979bb1"],
    [146, 18, 12, 4.1, "#82969a", "#707f92"],
  ]) {
    const offset = positions.length / 3;
    shadow.set(low);
    crest.set(high);
    for (let i = 0; i <= steps; i++) {
      const a = i * Math.PI * 2 / steps;
      const x = Math.cos(a), z = Math.sin(a);
      const sunward = Math.max(0, x * sunDirection.x + z * sunDirection.z) ** 4;
      const fold = Math.sin(7 * a + phase + 1.4 * Math.sin(3 * a));
      const face = 0.5 + 0.5 * Math.sin(15 * a + phase + 2.7 * Math.sin(a * 9));
      const h = height + amplitude * (0.55 * Math.cos(3 * a + phase)
        + 0.33 * fold + 0.20 * Math.sin(13 * a + phase) + 0.075 * Math.sin(28 * a));
      for (const u of [0, 0.53, 1]) {
        const r = radius - (1 - u) * (19 + 4 * fold);
        positions.push(r * x, -8 + (h + 8) * u, r * z);
        tint.copy(shadow).lerp(crest, u * (0.56 + 0.40 * face))
          .lerp(haze, 0.62 * (1 - u)).lerp(sunset, sunward * (0.30 + 0.17 * u));
        colors.push(tint.r, tint.g, tint.b);
        ridgeMeta.push(u, radius > 200 ? 1.0 : 0.0);
      }
      if (i < steps) for (let j = 0; j < 2; j++) {
        const v = offset + i * 3 + j;
        indices.push(v, v + 3, v + 1, v + 1, v + 3, v + 4);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("ridgeMeta", new Float32BufferAttribute(ridgeMeta, 2));
  geometry.setIndex(indices);

  const uniforms = {
    uFogColor: atmosphereUniforms?.uFogColor ?? { value: new Color("#94a7ae") },
    uMistColor: atmosphereUniforms?.uMistColor ?? { value: new Color("#adc6cb") },
    uSunTint: atmosphereUniforms?.uSunTint ?? { value: new Vector3(1.0, 0.64, 0.37) },
    uSunDirection: atmosphereUniforms?.uSunDirection ?? { value: sunDirection.clone() },
    uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
    uFogVeil: atmosphereUniforms?.uFogVeil ?? { value: 0.0 },
    uCloudDarkness: atmosphereUniforms?.uCloudDarkness ?? { value: 0.0 },
    uCloudPhase: atmosphereUniforms?.uCloudPhase ?? { value: 0.0 },
    uLightningFlash: atmosphereUniforms?.uLightningFlash ?? { value: 0.0 },
    uLightningDir: atmosphereUniforms?.uLightningDir ?? { value: new Vector3(0.24, 0.27, -0.93).normalize() },
  };
  const material = new ShaderMaterial({
    uniforms,
    fog: false,
    side: DoubleSide,
    vertexShader: `
      attribute vec3 color;
      attribute vec2 ridgeMeta;
      varying vec3 vColor;
      varying vec2 vMeta;
      varying float vSunAlign;
      varying float vLightningAlign;
      varying float vAzimuth;
      uniform vec3 uSunDirection;
      uniform vec3 uLightningDir;
      void main() {
        vColor = color;
        vMeta = ridgeMeta;
        vec3 dir = normalize(vec3(position.x, 0.0, position.z));
        vSunAlign = pow(max(0.0, dot(dir, normalize(vec3(uSunDirection.x, 0.0, uSunDirection.z)))), 3.0);
        vLightningAlign = pow(max(0.0, dot(dir, normalize(vec3(uLightningDir.x, 0.0, uLightningDir.z)))), 4.0);
        vAzimuth = atan(position.z, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uFogColor;
      uniform vec3 uMistColor;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      uniform float uFogVeil;
      uniform float uCloudDarkness;
      uniform float uCloudPhase;
      uniform float uLightningFlash;
      varying vec3 vColor;
      varying vec2 vMeta;
      varying float vSunAlign;
      varying float vLightningAlign;
      varying float vAzimuth;
      void main() {
        float heightFrac = vMeta.x;
        float isFar = vMeta.y;
        vec3 base = mix(vColor, vColor * mix(vec3(1.0), vec3(0.26, 0.35, 0.54), uStarStrength), 0.72);
        base *= mix(1.0, 0.76, uCloudDarkness * 0.7);
        // Stronger aerial perspective on the outer ridge and during fog/rain.
        float clearFactor = (0.30 + 0.70 * smoothstep(0.04, 0.95, heightFrac))
          * mix(1.0, 0.74, isFar)
          * (1.0 - uFogVeil * mix(0.55, 0.78, isFar));
        vec3 ridge = mix(uFogColor, base, clamp(clearFactor, 0.08, 1.0));
        // Drifting mountain-waist mist ribbons (山腰流云)
        float bandCenter = mix(0.36, 0.52, isFar);
        float bandHeight = exp(-pow((heightFrac - bandCenter) / 0.19, 2.0));
        float mistWave = 0.5 + 0.5 * sin(vAzimuth * 5.0 + uCloudPhase * 0.11 + isFar * 2.1)
          * cos(vAzimuth * 11.0 - uCloudPhase * 0.07 + heightFrac * 4.0);
        float waistMist = bandHeight * smoothstep(0.28, 0.85, mistWave) * (0.16 + 0.42 * uFogVeil + 0.14 * uCloudDarkness);
        ridge = mix(ridge, mix(uFogColor, uMistColor, 0.55), clamp(waistMist, 0.0, 0.78));
        // Sunlit rim scatter on ridges
        ridge += uSunTint * vSunAlign * (0.04 + 0.085 * heightFrac) * (1.0 - 0.68 * uStarStrength) * (1.0 - uCloudDarkness * 0.75);
        // Distant lightning rim flash on storm ridges
        if (uLightningFlash > 0.005) {
          ridge += vec3(0.42, 0.54, 0.86) * uLightningFlash * vLightningAlign * (0.25 + 0.75 * heightFrac) * 0.48;
        }
        gl_FragColor = vec4(ridge, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new Mesh(geometry, material);
}
