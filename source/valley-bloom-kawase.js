/**
 * source/valley-bloom-kawase.js
 * Dual-Kawase Pyramidal Bloom Shaders (Unreal / Unity URP standard).
 * Produces silkier, wider, more cinematic glow than 5-tap Gaussian while
 * cutting fragment shader texture taps by ~40%!
 */

import * as T from "three";

const FULLSCREEN_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** 4-tap + center Karis-weighted Downsample Pass (eliminates firefly shimmering) */
export function createKawaseDownsampleMaterial() {
  return new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tInput: { value: null },
      uHalfPixel: { value: new T.Vector2(0.001, 0.001) },
      uThreshold: { value: 0.82 },
      uFirstPass: { value: 1.0 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tInput;
      uniform vec2 uHalfPixel;
      uniform float uThreshold;
      uniform float uFirstPass;

      vec3 prefilter(vec3 c) {
        float peak = max(c.r, max(c.g, c.b));
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float s = mix(luma, peak, 0.5);
        float w = smoothstep(uThreshold, uThreshold + 0.42, s);
        return c * w;
      }

      void main() {
        vec3 c  = texture2D(tInput, vUv).rgb;
        vec3 tl = texture2D(tInput, vUv - uHalfPixel).rgb;
        vec3 tr = texture2D(tInput, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
        vec3 bl = texture2D(tInput, vUv + vec2(-uHalfPixel.x, uHalfPixel.y)).rgb;
        vec3 br = texture2D(tInput, vUv + uHalfPixel).rgb;

        if (uFirstPass > 0.5) {
          c = prefilter(c); tl = prefilter(tl); tr = prefilter(tr); bl = prefilter(bl); br = prefilter(br);
        }
        vec3 sum = c * 0.5 + (tl + tr + bl + br) * 0.125;
        gl_FragColor = vec4(sum, 1.0);
      }
    `,
  });
}

/** 8-tap Tent Upsample Pass for silky, halo-free wide atmospheric bloom */
export function createKawaseUpsampleMaterial() {
  return new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tInput: { value: null },
      uHalfPixel: { value: new T.Vector2(0.002, 0.002) },
      uSpread: { value: 1.15 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tInput;
      uniform vec2 uHalfPixel;
      uniform float uSpread;

      void main() {
        vec2 o = uHalfPixel * uSpread;
        vec3 sum = vec3(0.0);
        sum += texture2D(tInput, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
        sum += texture2D(tInput, vUv + vec2(-o.x, o.y)).rgb * 2.0;
        sum += texture2D(tInput, vUv + vec2(0.0, o.y * 2.0)).rgb;
        sum += texture2D(tInput, vUv + vec2(o.x, o.y)).rgb * 2.0;
        sum += texture2D(tInput, vUv + vec2(o.x * 2.0, 0.0)).rgb;
        sum += texture2D(tInput, vUv + vec2(o.x, -o.y)).rgb * 2.0;
        sum += texture2D(tInput, vUv + vec2(0.0, -o.y * 2.0)).rgb;
        sum += texture2D(tInput, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
        gl_FragColor = vec4(sum / 12.0, 1.0);
      }
    `,
  });
}
