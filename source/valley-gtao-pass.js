/**
 * source/valley-gtao-pass.js
 * Lightweight 8-tap View-Space Horizon-Based Ambient Occlusion (GTAO-inspired)
 * shader for Three.js WebGLRenderTarget with DepthTexture.
 * Adds crisp physical contact shadows under rocks, tree roots, grass clumps, and bridges.
 */

import * as T from "three";

export function createValleyGtaoMaterial({ radius = 1.15, intensity = 0.72, bias = 0.035 } = {}) {
  return new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: null },
      tDepth: { value: null },
      uResolution: { value: new T.Vector2(1280, 720) },
      uNear: { value: 0.1 },
      uFar: { value: 240.0 },
      uRadius: { value: radius },
      uIntensity: { value: intensity },
      uBias: { value: bias },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D tScene;
      uniform sampler2D tDepth;
      uniform vec2 uResolution;
      uniform float uNear;
      uniform float uFar;
      uniform float uRadius;
      uniform float uIntensity;
      uniform float uBias;

      float getLinearDepth(vec2 uv) {
        float fragCoordZ = texture2D(tDepth, uv).x;
        float viewZ = perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
        return -viewZ;
      }

      void main() {
        vec4 baseColor = texture2D(tScene, vUv);
        float centerZ = getLinearDepth(vUv);

        // Skip distant sky & horizon fog (> 65m) for zero sky darkening
        if (centerZ > 65.0) {
          gl_FragColor = baseColor;
          return;
        }

        // Interleaved gradient noise rotates the 8-tap kernel per pixel
        float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.28318;
        vec2 texel = 1.0 / uResolution;
        float screenRad = clamp((uRadius * 18.0) / max(1.0, centerZ), 2.5, 22.0);

        float occ = 0.0;
        for (int i = 0; i < 8; i++) {
          float ang = rot + float(i) * 0.78539816;
          float stepR = (0.45 + 0.55 * fract(float(i) * 0.37)) * screenRad;
          vec2 sampleUv = vUv + vec2(cos(ang), sin(ang)) * texel * stepR;
          float sampleZ = getLinearDepth(sampleUv);
          float dz = centerZ - sampleZ;
          // Range-checked contact occlusion (avoids dark halos around distant foreground silhouettes)
          float rangeWeight = 1.0 - smoothstep(uRadius * 0.55, uRadius * 1.45, abs(dz));
          occ += step(uBias, dz) * rangeWeight;
        }

        float ao = 1.0 - (occ / 8.0) * uIntensity * (1.0 - smoothstep(38.0, 62.0, centerZ));
        // Preserve warm ambient tint in deep contact shadows instead of muddy black
        vec3 shadowTint = mix(vec3(0.76, 0.84, 0.90), vec3(1.0), ao);
        gl_FragColor = vec4(baseColor.rgb * ao * shadowTint, baseColor.a);
      }
    `,
  });
}

/** Pure helper for testing GTAO distance falloff */
export function computeGtaoDistanceFade(linearDepth, startFade = 38, endFade = 62) {
  if (linearDepth <= startFade) return 1;
  if (linearDepth >= endFade) return 0;
  const t = (linearDepth - startFade) / (endFade - startFade);
  return 1 - (t * t * (3 - 2 * t));
}
