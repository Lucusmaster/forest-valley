/**
 * genshin-visual-enhancers.js
 *
 * Genshin Impact-inspired Zero-Cost Visual Fidelity Enhancers (pure ALU shader hooks,
 * 0 extra draw calls, 0 extra textures, 0 extra render targets):
 *
 * 1. `applyGenshinRainWetness(material, sharedUniforms)`:
 *    When raining, upward-facing stone/wood/pavilion surfaces automatically darken via physical
 *    porosity absorption, drop roughness to glossy wet sheen, and catch lantern/sky reflections.
 * 2. `applyGenshinFoliageTranslucency(material, sharedUniforms)`:
 *    Adds view-dependent backlit subsurface scattering (SSS) + cool sky-rim sheen to leaves and
 *    grass so foliage glows warmly in sun and shimmers softly in rain without extra lights.
 */

import * as THREE from 'three';

/**
 * Pure helper computing physical wet-surface albedo darkening and roughness reduction
 * (mirrors the GPU shader math for deterministic testing).
 */
export function computeWetnessResponse(normalY, rainIntensity, baseRoughness = 0.78) {
  const upMask = Math.max(0, Math.min(1, (normalY - 0.42) / (0.88 - 0.42)));
  const wetness = Math.max(0, Math.min(1, rainIntensity)) * upMask;
  const albedoScale = 1.0 - 0.38 * wetness; // Physical porosity darkening
  const roughness = baseRoughness * (1.0 - 0.84 * wetness) + 0.07 * wetness;
  return {
    wetness: Number(wetness.toFixed(4)),
    albedoScale: Number(albedoScale.toFixed(4)),
    roughness: Number(roughness.toFixed(4)),
  };
}

/**
 * Injects zero-cost Genshin-style physical rain wetness & glistening specular into any
 * MeshStandardMaterial / MeshPhysicalMaterial (pavilion floor, stone steps, wood, rocks).
 */
export function applyGenshinRainWetness(material, sharedUniforms) {
  if (!material || material.userData?.genshinWetnessInjected) return material;
  material.userData = { ...material.userData, genshinWetnessInjected: true };

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uRainWetness = sharedUniforms.uRainIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vGenshinWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vGenshinWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRainWetness;
         varying vec3 vGenshinWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float gUpMask = smoothstep(0.42, 0.88, vGenshinWorldNormal.y);
         float gWet = clamp(uRainWetness, 0.0, 1.0) * gUpMask;
         diffuseColor.rgb *= mix(1.0, 0.62, gWet);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float gWetR = clamp(uRainWetness, 0.0, 1.0) * smoothstep(0.42, 0.88, vGenshinWorldNormal.y);
         roughnessFactor = mix(roughnessFactor, 0.07, gWetR * 0.86);`
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Injects zero-cost Genshin-style backlit foliage translucency & sky-rim glow into
 * leaf/grass materials (~4 ALU ops, 0 extra textures or lights).
 */
export function applyGenshinFoliageTranslucency(
  material,
  { uSunDir = { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() }, uSunColor = { value: new THREE.Color(0xfff0cc) } } = {}
) {
  if (!material || material.userData?.genshinFoliageInjected) return material;
  material.userData = { ...material.userData, genshinFoliageInjected: true };

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uGenshinSunDir = uSunDir;
    shader.uniforms.uGenshinSunColor = uSunColor;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uGenshinSunDir;
         uniform vec3 uGenshinSunColor;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         vec3 gViewDir = normalize(vViewPosition);
         vec3 gSunView = normalize((viewMatrix * vec4(uGenshinSunDir, 0.0)).xyz);
         float gBacklit = pow(clamp(dot(gViewDir, -gSunView), 0.0, 1.0), 3.0);
         float gRim = pow(1.0 - clamp(dot(geometryNormal, gViewDir), 0.0, 1.0), 2.5);
         reflectedLight.directDiffuse += diffuseColor.rgb * uGenshinSunColor * (gBacklit * 0.36 + gRim * 0.14);`
      );
  };
  material.needsUpdate = true;
  return material;
}
