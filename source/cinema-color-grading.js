/**
 * cinema-color-grading.js
 *
 * Single-Pass Professional Photography & Cinema Color-Grading Shader + Live Filter Switcher UI
 * for Forest Valley (Three.js 0.180+).
 *
 * Zero extra scene passes & zero performance hit: runs inside the final post-composite pass
 * (replacing harsh CAS sharpening & flat linear clipping that caused chalky white noise).
 *
 * Key Photographic Pipeline Stages (DaVinci Resolve / AgX order):
 * 1. Soft Optical Highlight Halation (5-tap luminance-thresholded warm bleed around sunlit leaves/eaves)
 * 2. Exposure & AgX-inspired Filmic Shoulder Roll-off (turns chalky white walls into creamy ivory!)
 * 3. 3-Way Lift / Gamma / Gain Split-Toning Color Wheels
 * 4. Selective Landscape HSL Sculpting (tames noisy lime-green grass & ochre ground, enriches maple red)
 * 5. Filmic S-Curve Contrast + Vibrance + Selective Ink-Wash Chroma Retention
 * 6. Natural Optical Vignette + Ultra-Fine Animated Film Grain
 */

import * as THREE from 'three';
import { CINEMA_PRESETS, CINEMA_PRESET_LIST, DEFAULT_CINEMA_PRESET, lerpCinemaPreset } from './cinema-color-presets.js';

export { CINEMA_PRESETS, CINEMA_PRESET_LIST, DEFAULT_CINEMA_PRESET, lerpCinemaPreset };

export function createCinemaGradingMaterial({
  sceneTexture = null,
  initialPresetId = DEFAULT_CINEMA_PRESET,
} = {}) {
  const p = CINEMA_PRESETS[initialPresetId] ?? CINEMA_PRESETS[DEFAULT_CINEMA_PRESET];

  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: sceneTexture },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 },
      uInputExposure: { value: 1 },
      uExposure: { value: p.exposure },
      uContrast: { value: p.contrast },
      uSaturation: { value: p.saturation },
      uVibrance: { value: p.vibrance },
      uLift: { value: new THREE.Vector3(...p.lift) },
      uGamma: { value: new THREE.Vector3(...p.gamma) },
      uGain: { value: new THREE.Vector3(...p.gain) },
      uGreenHueShift: { value: p.greenHueShift },
      uGreenSatScale: { value: p.greenSatScale },
      uRedSatScale: { value: p.redSatScale },
      uYellowLumScale: { value: p.yellowLumScale },
      uHalation: { value: p.halation },
      uVignette: { value: p.vignette },
      uGrain: { value: p.grain },
      uChromaRetention: { value: p.chromaRetention },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uInputExposure;
      uniform float uExposure;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uVibrance;
      uniform vec3 uLift;
      uniform vec3 uGamma;
      uniform vec3 uGain;
      uniform float uGreenHueShift;
      uniform float uGreenSatScale;
      uniform float uRedSatScale;
      uniform float uYellowLumScale;
      uniform float uHalation;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uChromaRetention;

      varying vec2 vUv;

      float luma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      vec3 sanitizeHdr(vec3 v) {
        return vec3(
          v.r >= 0.0 ? min(v.r, 64.0) : 0.0,
          v.g >= 0.0 ? min(v.g, 64.0) : 0.0,
          v.b >= 0.0 ? min(v.b, 64.0) : 0.0
        );
      }

      // AgX-inspired smooth highlight shoulder (prevents chalky white walls & neon clipping)
      vec3 agxFilmic(vec3 x) {
        x = sanitizeHdr(x);
        // Subtle chroma desaturation in extreme highlights like real film emulsion
        float peak = max(x.r, max(x.g, x.b));
        float roll = smoothstep(0.85, 2.6, peak);
        x = mix(x, vec3(luma(x)) * vec3(1.02, 1.0, 0.96), roll * 0.28);

        const float a = 2.42;
        const float b = 0.04;
        const float c = 2.38;
        const float d = 0.62;
        const float e = 0.15;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      vec3 rgb2hsl(vec3 c) {
        c = clamp(c, 0.0, 1.0);
        float maxC = max(c.r, max(c.g, c.b));
        float minC = min(c.r, min(c.g, c.b));
        float h = 0.0;
        float s = 0.0;
        float l = 0.5 * (maxC + minC);
        float d = maxC - minC;
        if (d > 0.0001) {
          float denom = l > 0.5 ? max(0.0001, 2.0 - maxC - minC) : max(0.0001, maxC + minC);
          s = clamp(d / denom, 0.0, 1.0);
          if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
          else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
          else h = (c.r - c.g) / d + 4.0;
          h /= 6.0;
        }
        return vec3(h, s, l);
      }

      float hue2rgb(float p, float q, float t) {
        if (t < 0.0) t += 1.0;
        if (t > 1.0) t -= 1.0;
        if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
        if (t < 0.5) return q;
        if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
        return p;
      }

      vec3 hsl2rgb(vec3 hsl) {
        if (hsl.y < 0.0001) return vec3(hsl.z);
        float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
        float p = 2.0 * hsl.z - q;
        return vec3(
          hue2rgb(p, q, hsl.x + 1.0 / 3.0),
          hue2rgb(p, q, hsl.x),
          hue2rgb(p, q, hsl.x - 1.0 / 3.0)
        );
      }

      float filmHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        vec3 col = sanitizeHdr(texture2D(tDiffuse, vUv).rgb * uInputExposure);

        // 1. Optical Highlight Halation (softens harsh backlit leaf/wall edges -> kills white noise!)
        if (uHalation > 0.005) {
          vec2 off = texel * 2.6;
          vec3 s1 = sanitizeHdr(texture2D(tDiffuse, vUv + vec2( off.x,  off.y)).rgb);
          vec3 s2 = sanitizeHdr(texture2D(tDiffuse, vUv + vec2(-off.x,  off.y)).rgb);
          vec3 s3 = sanitizeHdr(texture2D(tDiffuse, vUv + vec2( off.x, -off.y)).rgb);
          vec3 s4 = sanitizeHdr(texture2D(tDiffuse, vUv + vec2(-off.x, -off.y)).rgb);
          vec3 blur = (0.25 * uInputExposure) * (s1 + s2 + s3 + s4);
          float hiMask = smoothstep(0.72, 1.35, luma(blur));
          // Real film halation scatters warm red-amber slightly wider than blue
          col += blur * vec3(1.08, 0.94, 0.80) * hiMask * uHalation * 0.42;
        }

        // 2. Exposure + AgX Filmic Tone Mapping + Display sRGB Encoding
        col = agxFilmic(col * uExposure);
        col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

        // 3. 3-Way DaVinci Lift / Gamma / Gain Color Wheels (clamped to [0, 1] before HSL)
        col = clamp(col * uGain + uLift * (1.0 - col), 0.0, 1.0);
        col = clamp(pow(max(col, vec3(0.0001)), 1.0 / max(uGamma, vec3(0.1))), 0.0, 1.0);

        // 4. Selective Landscape HSL Sculpting (tame noisy grass/ground, enrich maple red)
        vec3 hsl = rgb2hsl(col);
        // Foliage green band (hue ~0.18..0.42)
        float greenMask = smoothstep(0.16, 0.24, hsl.x) * (1.0 - smoothstep(0.38, 0.48, hsl.x));
        hsl.x = fract(hsl.x + greenMask * uGreenHueShift);
        hsl.y *= mix(1.0, uGreenSatScale, greenMask);

        // Ochre/yellow ground band (hue ~0.08..0.18)
        float yellowMask = smoothstep(0.06, 0.11, hsl.x) * (1.0 - smoothstep(0.16, 0.22, hsl.x));
        hsl.z *= mix(1.0, uYellowLumScale, yellowMask * hsl.y);

        // Maple & lantern cinnabar red band (hue <0.07 or >0.92)
        float redMask = (1.0 - smoothstep(0.04, 0.09, hsl.x)) + smoothstep(0.90, 0.96, hsl.x);
        hsl.y = clamp(hsl.y * mix(1.0, uRedSatScale, clamp(redMask, 0.0, 1.0)), 0.0, 1.0);

        // Optional Ink-Wash selective chroma retention (for Leica Ink preset)
        if (uChromaRetention < 0.99) {
          float keep = max(uChromaRetention, clamp(redMask, 0.0, 1.0) * 0.78);
          hsl.y *= keep;
        }
        col = hsl2rgb(hsl);

        // 5. Filmic S-Curve Contrast + Natural Vibrance & Saturation
        col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
        float lum = luma(col);
        float maxCh = max(col.r, max(col.g, col.b));
        float minCh = min(col.r, min(col.g, col.b));
        float satAmt = uSaturation + uVibrance * (1.0 - (maxCh - minCh));
        col = clamp(mix(vec3(lum), col, satAmt), 0.0, 1.0);

        // 6. Natural Optical Vignette + Ultra-Fine Organic Film Grain
        vec2 centered = (vUv - 0.5) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
        float vig = 1.0 - dot(centered, centered) * uVignette * 0.58;
        col *= clamp(vig, 0.55, 1.0);

        if (uGrain > 0.001) {
          float g = (filmHash(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5) * uGrain;
          // Film grain lives mostly in midtones, disappearing in clean shadows & whites
          float midMask = 4.0 * lum * (1.0 - lum);
          col = clamp(col + g * midMask, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  function applyPresetValues(vals) {
    material.uniforms.uExposure.value = vals.exposure;
    material.uniforms.uContrast.value = vals.contrast;
    material.uniforms.uSaturation.value = vals.saturation;
    material.uniforms.uVibrance.value = vals.vibrance;
    material.uniforms.uLift.value.set(...vals.lift);
    material.uniforms.uGamma.value.set(...vals.gamma);
    material.uniforms.uGain.value.set(...vals.gain);
    material.uniforms.uGreenHueShift.value = vals.greenHueShift;
    material.uniforms.uGreenSatScale.value = vals.greenSatScale;
    material.uniforms.uRedSatScale.value = vals.redSatScale;
    material.uniforms.uYellowLumScale.value = vals.yellowLumScale;
    material.uniforms.uHalation.value = vals.halation;
    material.uniforms.uVignette.value = vals.vignette;
    material.uniforms.uGrain.value = vals.grain;
    material.uniforms.uChromaRetention.value = vals.chromaRetention;
  }

  let currentPreset = p;
  let targetPreset = p;
  let blendT = 1.0;

  return {
    material,
    getPresetId() {
      return targetPreset.id;
    },
    setPreset(presetId, { instant = false } = {}) {
      const next = CINEMA_PRESETS[presetId];
      if (!next) return false;
      if (instant) {
        currentPreset = next;
        targetPreset = next;
        blendT = 1.0;
        applyPresetValues(next);
      } else {
        currentPreset = lerpCinemaPreset(currentPreset, targetPreset, blendT);
        targetPreset = next;
        blendT = 0.0;
      }
      return true;
    },
    update(dt, clock) {
      material.uniforms.uTime.value = clock;
      if (blendT < 1.0) {
        blendT = Math.min(1.0, blendT + dt * 2.8); // Silky 0.35s cinema crossfade
        applyPresetValues(lerpCinemaPreset(currentPreset, targetPreset, blendT));
      }
    },
  };
}

/**
 * Compact In-Game & Photo-Mode Photography Filter Switcher Bar (toggle with [H] or Camera icon).
 */
export function createCinemaFilterBar({ onSelectPreset, onCapture = null, initialPresetId = DEFAULT_CINEMA_PRESET, showOriginal = false, mountParent = null } = {}) {
  if (typeof document === 'undefined') {
    return { show() {}, hide() {}, toggle() {}, setActive() {}, dispose() {} };
  }

  let activeId = initialPresetId;
  let visible = false;

  const bar = document.createElement('div');
  bar.id = 'cinema-filter-bar';
  bar.style.cssText = [
    'position:fixed', 'bottom:86px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:52', 'display:none', 'gap:8px', 'padding:8px 12px',
    'background:rgba(10,20,26,0.84)', 'backdrop-filter:blur(12px)',
    'border:1px solid rgba(255,235,195,0.28)', 'border-radius:14px',
    'box-shadow:0 10px 30px rgba(0,0,0,0.45)', 'max-width:92vw', 'overflow-x:auto',
    'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
  ].join(';');

  const buttons = new Map();
  const presets = showOriginal ? [{ id: null, name: '原景', subtitle: '关闭实时摄影滤镜' }, ...CINEMA_PRESET_LIST] : CINEMA_PRESET_LIST;
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = preset.subtitle;
    btn.textContent = preset.name;
    btn.style.cssText = [
      'cursor:pointer', 'border-radius:999px', 'padding:5px 13px',
      'font-size:12.5px', 'white-space:nowrap', 'transition:all 0.2s ease',
    ].join(';');
    btn.addEventListener('click', () => {
      activeId = preset.id;
      syncStyles();
      if (onSelectPreset) onSelectPreset(preset.id);
    });
    buttons.set(preset.id, btn);
    bar.appendChild(btn);
  }

  if (typeof onCapture === 'function') {
    const divider = document.createElement('span');
    divider.style.cssText = 'width:1px;align-self:stretch;margin:2px 2px;background:rgba(255,235,195,0.22);flex-shrink:0';
    bar.appendChild(divider);

    const shutter = document.createElement('button');
    shutter.type = 'button';
    shutter.title = '静景留影 (P)';
    shutter.textContent = '留影 (P)';
    shutter.style.cssText = [
      'cursor:pointer', 'border-radius:999px', 'padding:5px 13px',
      'font-size:12.5px', 'white-space:nowrap', 'transition:all 0.2s ease',
      'background:rgba(255,244,214,0.16)', 'border:1px solid rgba(253,224,135,0.52)',
      'color:#fef3c7', 'font-weight:600',
    ].join(';');
    shutter.addEventListener('click', () => {
      onCapture();
    });
    bar.appendChild(shutter);
  }

  function syncStyles() {
    for (const [id, btn] of buttons.entries()) {
      const active = id === activeId;
      btn.style.background = active ? 'rgba(253,224,135,0.24)' : 'rgba(255,255,255,0.06)';
      btn.style.border = active ? '1px solid #fde087' : '1px solid rgba(255,255,255,0.14)';
      btn.style.color = active ? '#fef3c7' : '#cbd5e1';
      btn.style.fontWeight = active ? '700' : '500';
    }
  }
  syncStyles();
  (mountParent || document.body).appendChild(bar);

  return {
    show() { visible = true; bar.style.display = 'flex'; },
    hide() { visible = false; bar.style.display = 'none'; },
    toggle() { visible ? this.hide() : this.show(); },
    setActive(id) { activeId = id; syncStyles(); },
    dispose() { bar.remove(); },
  };
}
