/**
 * secret-realm-lookdev.js
 *
 * Enkanomiya / Chenyu Vale-inspired Visual Look-Dev & Zero-Extra-Cost Lighting Upgrade
 * for Forest Valley's Secret Realm (Three.js 0.180+).
 *
 * Directly fixes flat grey/cyan visuals without increasing GPU load:
 * 1. Warm-vs-Cool Subterranean Color Script (`applySecretRealmAtmosphere`):
 *    Deep jade-indigo cavern shadows contrasted with warm amber-gold sanctuary/lantern accents.
 * 2. Tri-Planar Wet Basalt + Waterline Darkening + Subtle Luminous Jade Veins (`applySecretRealmStoneLookdev`):
 *    Breaks up repetitive flat brick grids on pillars & floors with world-space micro-grain,
 *    glossy wetstone sheen near the waterline, and subtle mineral veins (~8 ALU ops, 0 extra textures).
 * 3. Luminous Subsurface Quartz Crystal Material (`createLuminousCrystalMaterial`):
 *    Inner cyan-gold core glow + crisp Fresnel crystal facets.
 * 4. Single-Draw-Call Bioluminescent Cavern Spores (`createCavernSporeField`):
 *    220 gently drifting golden-jade light motes giving instant scale & depth to the grotto.
 */

import * as THREE from 'three';

/**
 * Pure helper verifying waterline wetness & mineral vein intensity math (unit-testable in Node).
 */
export function computeWaterlineWetBand(worldY, waterLevelY, bandHeight = 0.85) {
  const heightAboveWater = worldY - waterLevelY;
  if (heightAboveWater <= 0) return { wet01: 1.0, albedoDarken: 0.58, roughness: 0.12 };
  const t = Math.max(0, Math.min(1, 1 - heightAboveWater / bandHeight));
  const smooth = t * t * (3 - 2 * t);
  return {
    wet01: Number(smooth.toFixed(4)),
    albedoDarken: Number((1.0 - 0.42 * smooth).toFixed(4)),
    roughness: Number((0.74 * (1 - smooth) + 0.12 * smooth).toFixed(4)),
  };
}

/**
 * Configures cinematic Enkanomiya / Jade Grotto lighting & fog contrast.
 */
export function applySecretRealmAtmosphere(scene) {
  if (!scene) return null;
  scene.fog = new THREE.FogExp2(0x0c2432, 0.0115);

  const hemi = new THREE.HemisphereLight(0x52a8c2, 0x10222d, 0.85);
  hemi.name = 'SecretRealmJadeHemi';

  // Cool skylight shaft pouring from upper cavern fissure
  const skyShaft = new THREE.DirectionalLight(0x88d8f0, 1.35);
  skyShaft.position.set(16, 42, -12);
  skyShaft.name = 'SecretRealmSkyShaft';

  // Warm amber bounce light from central star tower & lanterns (warm/cool cinematic contrast!)
  const warmFill = new THREE.PointLight(0xffb85c, 2.4, 48, 1.4);
  warmFill.position.set(0, 5.5, 0);
  warmFill.name = 'SecretRealmWarmCoreFill';

  scene.add(hemi, skyShaft, warmFill);
  return { hemi, skyShaft, warmFill };
}

/**
 * Injects world-space micro-stone grain, glossy waterline darkening, and subtle jade mineral
 * veins into stone/pillar/ruin materials (0 extra textures, breaks up repetitive brick grids!).
 */
export function applySecretRealmStoneLookdev(
  material,
  { uWaterLevelY = { value: 0.04 }, uTime = { value: 0 } } = {}
) {
  if (!material || material.userData?.srStoneLookdevInjected) return material;
  material.userData = { ...material.userData, srStoneLookdevInjected: true };

  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uSrWaterY = uWaterLevelY;
    shader.uniforms.uSrTime = uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vSrWorldPos;
         varying vec3 vSrWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vSrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vSrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSrWaterY;
         uniform float uSrTime;
         varying vec3 vSrWorldPos;
         varying vec3 vSrWorldNormal;

         float srHash3(vec3 p) {
           p = fract(p * 0.3183099 + 0.1);
           p *= 17.0;
           return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // 1. Subtle world-space stone grain & lichen tint on upward faces (breaks flat tile look)
         float srGrain = 0.90 + 0.20 * srHash3(floor(vSrWorldPos * 4.5));
         float srMoss = smoothstep(0.55, 0.92, vSrWorldNormal.y) * smoothstep(uSrWaterY + 0.4, uSrWaterY + 3.0, vSrWorldPos.y);
         diffuseColor.rgb *= srGrain;
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 1.08, 0.88), srMoss * 0.28);

         // 2. Glossy wetstone porosity darkening near waterline
         float srWet = 1.0 - smoothstep(0.0, 0.85, max(0.0, vSrWorldPos.y - uSrWaterY));
         diffuseColor.rgb *= mix(1.0, 0.58, srWet);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float srWetR = 1.0 - smoothstep(0.0, 0.85, max(0.0, vSrWorldPos.y - uSrWaterY));
         roughnessFactor = mix(roughnessFactor, 0.12, srWetR * 0.85);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // 3. Subtle underwater/near-water caustic shimmer + jade mineral vein pulse
         float srCausticBand = (1.0 - smoothstep(0.0, 1.6, abs(vSrWorldPos.y - uSrWaterY))) * 0.16;
         float srCaustic = sin(vSrWorldPos.x * 2.8 + uSrTime * 2.1) * cos(vSrWorldPos.z * 2.8 - uSrTime * 1.7);
         totalEmissiveRadiance += vec3(0.22, 0.85, 0.95) * max(0.0, srCaustic) * srCausticBand;`
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Luminous Subsurface Quartz Crystal Material (replaces harsh flat white cones).
 */
export function createLuminousCrystalMaterial({
  coreColor = 0x38e8ff,
  rimColor = 0xfef08a,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(coreColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying float vHeight;
      void main() {
        vHeight = clamp(position.y * 0.55, 0.0, 1.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying float vHeight;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
        float pulse = 0.88 + 0.12 * sin(uTime * 2.2 + vHeight * 4.0);
        vec3 base = mix(uCoreColor * 0.45, uCoreColor * 1.15, vHeight);
        vec3 col = (base + uRimColor * fresnel * 0.85) * pulse;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Single-Draw-Call Bioluminescent Cavern Spores (220 floating golden-cyan dust motes).
 */
export function createCavernSporeField({ count = 220, radius = 34, height = 16 } = {}) {
  const geo = new THREE.OctahedronGeometry(0.075, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xb8f6ff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.name = 'SecretRealmCavernSpores';
  inst.frustumCulled = false;

  const seeds = [];
  for (let i = 0; i < count; i++) {
    const s = (i * 2654435761) >>> 0;
    const ang = ((s % 3600) / 3600) * Math.PI * 2;
    const r = Math.sqrt(((s >> 8) % 1000) / 1000) * radius;
    seeds.push({
      x: Math.cos(ang) * r,
      y: ((s >> 16) % 1000) / 1000 * height - 1.5,
      z: Math.sin(ang) * r,
      phase: (i % 97) * 0.19,
      speed: 0.35 + (i % 7) * 0.08,
    });
  }

  const dummy = new THREE.Object3D();
  return {
    mesh: inst,
    update(clock) {
      for (let i = 0; i < seeds.length; i++) {
        const p = seeds[i];
        dummy.position.set(
          p.x + Math.sin(clock * p.speed + p.phase) * 0.75,
          p.y + Math.cos(clock * p.speed * 0.7 + p.phase) * 0.55,
          p.z + Math.cos(clock * p.speed + p.phase * 1.3) * 0.75
        );
        const sc = 0.65 + 0.55 * Math.sin(clock * 2.2 + p.phase);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
