/**
 * genshin-camera-and-drs.js
 *
 * Genshin Impact-inspired Smooth Hysteresis DRS Governor + Character/Wildlife Stylized Rim Light.
 *
 * 1. `GenshinDrsGovernor` (re-exported from core): Smoothly scales 3D render target resolution
 *    between 0.72x and 1.0x with asymmetric hysteresis while keeping UI/HUD razor-sharp at 100%,
 *    eliminating sudden frame-time stutters on integrated GPUs.
 * 2. `applyGenshinCharacterRim(material, options)`: Adds Genshin's iconic view-space Fresnel
 *    rim light (~3 ALU ops, 0 extra lights) to the player traveler, fox, deer, and turtles so
 *    living creatures pop crisply against misty/rainy backgrounds.
 */

import * as THREE from 'three';
import { GenshinDrsGovernor } from './genshin-pipeline-core.js';

export { GenshinDrsGovernor };

/**
 * Injects zero-cost Genshin-style view-space Fresnel rim lighting into character/wildlife materials.
 */
export function applyGenshinCharacterRim(
  material,
  {
    uRimColor = { value: new THREE.Color(0xfff1d0) },
    uRimStrength = { value: 0.32 },
    uRimPower = { value: 3.2 },
  } = {}
) {
  if (!material || material.userData?.genshinCharacterRimInjected) return material;
  material.userData = { ...material.userData, genshinCharacterRimInjected: true };

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uGenshinRimColor = uRimColor;
    shader.uniforms.uGenshinRimStrength = uRimStrength;
    shader.uniforms.uGenshinRimPower = uRimPower;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uGenshinRimColor;
         uniform float uGenshinRimStrength;
         uniform float uGenshinRimPower;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         vec3 gRimV = normalize(vViewPosition);
         float gRimFresnel = pow(1.0 - clamp(dot(geometryNormal, gRimV), 0.0, 1.0), uGenshinRimPower);
         reflectedLight.indirectSpecular += uGenshinRimColor * gRimFresnel * uGenshinRimStrength;`
      );
  };
  material.needsUpdate = true;
  return material;
}
